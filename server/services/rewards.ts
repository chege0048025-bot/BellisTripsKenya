import type { DatabaseSync } from 'node:sqlite';
import { emitRealtimeEvent } from '../realtime.ts';
import { generateId, hasPermission, ServiceError } from '../security.ts';
import {
  ORDER_REWARD_POINTS,
  REFERRAL_REWARD_POINTS,
} from '../types.ts';
import type { AuthUser, WalletSummary } from '../types.ts';
import { sendWebPushToUser } from './webPush.ts';

export { ServiceError };

export function writeAuditLog(
  db: DatabaseSync,
  params: {
    actorId: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetId: string;
    details: Record<string, unknown>;
    suspicious?: boolean;
  }
): void {
  const id = generateId('aud');
  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, suspicious_flag, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.actorId,
    params.actorRole,
    params.action,
    params.targetType,
    params.targetId,
    JSON.stringify(params.details),
    params.suspicious ? 1 : 0,
    createdAt
  );

  if (params.suspicious) {
    emitRealtimeEvent('admins', 'security:alert', {
      id,
      action: params.action,
      actorId: params.actorId,
      actorRole: params.actorRole,
      targetType: params.targetType,
      targetId: params.targetId,
      createdAt,
    });
  }
}

export interface CreatedNotificationPayload {
  id: string;
  user_id: string | null;
  category: 'ORDER' | 'REWARDS' | 'PROMOTIONS' | 'ERRANDS' | 'ACCOUNT' | 'RIDER';
  title: string;
  message: string;
  link_tab: string | null;
  link_ref_id: string | null;
  is_read: boolean;
  created_at: string;
}

export function createNotification(
  db: DatabaseSync,
  params: {
    userId: string | null;
    category: 'ORDER' | 'REWARDS' | 'PROMOTIONS' | 'ERRANDS' | 'ACCOUNT' | 'RIDER';
    title: string;
    message: string;
    linkTab?: string;
    linkRefId?: string;
  }
): CreatedNotificationPayload {
  const id = generateId('ntf');
  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO notifications (id, user_id, category, title, message, link_tab, link_ref_id, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    params.userId,
    params.category,
    params.title,
    params.message,
    params.linkTab ?? null,
    params.linkRefId ?? null,
    createdAt
  );

  const notification: CreatedNotificationPayload = {
    id,
    user_id: params.userId,
    category: params.category,
    title: params.title,
    message: params.message,
    link_tab: params.linkTab ?? null,
    link_ref_id: params.linkRefId ?? null,
    is_read: false,
    created_at: createdAt,
  };

  emitRealtimeEvent(
    params.userId === null ? 'all' : { userId: params.userId },
    'notification:created',
    {
      notification,
    }
  );

  // Trigger native W3C Web Push asynchronously after DB writes/transactions settle
  const targetUrl = params.linkTab ? `/?tab=${encodeURIComponent(params.linkTab)}` : '/?tab=notifications';
  queueMicrotask(() => {
    try {
      const enabledRow = db
        .prepare(`SELECT value FROM app_settings WHERE key = 'rider_notifications_web_push_enabled'`)
        .get() as { value: string } | undefined;
      if (enabledRow?.value === 'false') return;

      const pushPayload = {
        title: params.title,
        body: params.message,
        url: targetUrl,
        tag: `bellis-ntf-${id}`,
        category: params.category,
        notificationId: id,
        urgent:
          params.category === 'ORDER' ||
          params.category === 'ERRANDS' ||
          params.category === 'RIDER',
      };

      if (params.userId) {
        const userRow = db
          .prepare(`SELECT notification_prefs_json FROM users WHERE id = ?`)
          .get(params.userId) as { notification_prefs_json?: string } | undefined;
        let prefs: { orders?: boolean; rewards?: boolean; promotions?: boolean } = {};
        try {
          prefs = JSON.parse(userRow?.notification_prefs_json || '{}');
        } catch {
          prefs = {};
        }
        const blockedByPref =
          ((params.category === 'ORDER' || params.category === 'ERRANDS') && prefs.orders === false) ||
          (params.category === 'REWARDS' && prefs.rewards === false) ||
          (params.category === 'PROMOTIONS' && prefs.promotions === false);
        if (!blockedByPref) {
          void sendWebPushToUser(db, params.userId, pushPayload);
        }
      } else {
        const subUsers = db
          .prepare(`SELECT DISTINCT user_id FROM push_subscriptions LIMIT 250`)
          .all() as Array<{ user_id: string }>;
        for (const row of subUsers) {
          void sendWebPushToUser(db, row.user_id, pushPayload);
        }
      }
    } catch {
      // Non-fatal push dispatch check (e.g. if db handle already closed in unit test teardown)
    }
  });

  return notification;
}

export function getCustomerWallet(db: DatabaseSync, customerId: string): WalletSummary {
  const row = db.prepare(`
    SELECT
      COALESCE(SUM(CASE
        WHEN status = 'APPROVED' THEN points
        WHEN transaction_type IN ('REDEEM', 'REVERSAL') AND status = 'APPROVED' THEN points
        ELSE 0
      END), 0) AS raw_available,
      COALESCE(SUM(CASE
        WHEN status = 'REVERSED' AND transaction_type IN ('ORDER_EARN', 'REFERRAL_EARN') THEN points
        ELSE 0
      END), 0) AS reversed_originals,
      COALESCE(SUM(CASE WHEN status = 'PENDING' AND points > 0 THEN points ELSE 0 END), 0) AS pending_points,
      COALESCE(SUM(CASE WHEN status = 'APPROVED' AND points > 0 THEN points ELSE 0 END), 0) AS lifetime_earned,
      COALESCE(SUM(CASE WHEN transaction_type = 'REDEEM' AND status = 'APPROVED' THEN ABS(points) ELSE 0 END), 0) AS points_redeemed
    FROM reward_transactions
    WHERE customer_id = ?
  `).get(customerId) as {
    raw_available: number;
    reversed_originals: number;
    pending_points: number;
    lifetime_earned: number;
    points_redeemed: number;
  };

  // Note: When a reward is reversed, original row becomes status='REVERSED' AND a negative REVERSAL row with status='APPROVED' is added,
  // OR we can add reversed_originals + raw_available so net change is 0!
  // Let's keep it crystal clear:
  // Original APPROVED (+5) + Reversal APPROVED (-5) = 0 if original stayed APPROVED, OR if original changed to REVERSED,
  // then raw_available only sums status='APPROVED'. If we mark original REVERSED AND insert negative REVERSAL (status='APPROVED'),
  // summing status='APPROVED' would subtract twice!
  // Therefore: keep REVERSAL row status='APPROVED' with negative points AND original row status='REVERSED' -> include reversed_originals in available balance math!
  const available = Math.max(0, Number(row.raw_available) + Number(row.reversed_originals));

  return {
    availablePoints: available,
    pendingPoints: Number(row.pending_points),
    lifetimeEarned: Number(row.lifetime_earned),
    pointsRedeemed: Number(row.points_redeemed),
  };
}

export function issuePendingOrderReward(
  db: DatabaseSync,
  orderId: string
): { created: boolean; transactionId: string | null } {
  const order = db.prepare(`
    SELECT id, order_number, user_id, total_amount, status, payment_status, created_at
    FROM orders WHERE id = ?
  `).get(orderId) as
    | {
        id: string;
        order_number: string;
        user_id: string;
        total_amount: number;
        status: string;
        payment_status: string;
        created_at: string;
      }
    | undefined;

  if (!order) {
    throw new ServiceError(404, 'Order not found.');
  }

  // Never issue reward for cancelled or non-delivered orders
  if (order.status !== 'DELIVERED') {
    return { created: false, transactionId: null };
  }

  // Idempotency check: one order reward per order
  const existing = db.prepare(`
    SELECT transaction_id FROM reward_transactions
    WHERE order_id = ? AND transaction_type = 'ORDER_EARN'
  `).get(order.id) as { transaction_id: string } | undefined;

  if (existing) {
    return { created: false, transactionId: existing.transaction_id };
  }

  // Check burst/suspicious order pattern (> 5 delivered rewards in last 10 minutes)
  const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const recentCountRow = db.prepare(`
    SELECT COUNT(*) AS cnt FROM reward_transactions
    WHERE customer_id = ? AND transaction_type = 'ORDER_EARN' AND created_at >= ?
  `).get(order.user_id, tenMinsAgo) as { cnt: number };

  const suspicious = recentCountRow.cnt >= 5;
  const txId = generateId('rtx');
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO reward_transactions (
      id, transaction_id, customer_id, order_id, referred_user_id,
      points, transaction_type, status, created_at, notes
    ) VALUES (?, ?, ?, ?, NULL, ?, 'ORDER_EARN', 'PENDING', ?, ?)
  `).run(
    generateId('rt'),
    txId,
    order.user_id,
    order.id,
    ORDER_REWARD_POINTS,
    now,
    suspicious
      ? `Flagged: high frequency (${recentCountRow.cnt + 1} orders in 10m) for ${order.order_number}`
      : `Earned on delivered order ${order.order_number}`
  );

  if (suspicious) {
    writeAuditLog(db, {
      actorId: 'system',
      actorRole: 'system',
      action: 'SUSPICIOUS_REWARD_VELOCITY',
      targetType: 'reward_transaction',
      targetId: txId,
      details: { customerId: order.user_id, orderId: order.id, recentCount: recentCountRow.cnt + 1 },
      suspicious: true,
    });
  }

  createNotification(db, {
    userId: order.user_id,
    category: 'REWARDS',
    title: 'Your 5 points are awaiting administrator approval.',
    message: `Order ${order.order_number} was delivered! ${ORDER_REWARD_POINTS} BellisTrips points are now pending verification.`,
    linkTab: 'rewards',
    linkRefId: txId,
  });

  // Also check if this user was referred and qualify their referrer's +15 pending reward
  qualifyReferralRewardIfEligible(db, order.user_id);

  return { created: true, transactionId: txId };
}

export function qualifyReferralRewardIfEligible(
  db: DatabaseSync,
  referredUserId: string
): { created: boolean; transactionId: string | null } {
  const referredUser = db.prepare(`
    SELECT id, name, referred_by_user_id FROM users WHERE id = ?
  `).get(referredUserId) as { id: string; name: string; referred_by_user_id: string | null } | undefined;

  if (!referredUser || !referredUser.referred_by_user_id) {
    return { created: false, transactionId: null };
  }

  const referrerId = referredUser.referred_by_user_id;
  if (referrerId === referredUserId) {
    return { created: false, transactionId: null };
  }

  // Must have at least 1 delivered order
  const delivered = db.prepare(`
    SELECT id FROM orders WHERE user_id = ? AND status = 'DELIVERED' LIMIT 1
  `).get(referredUserId) as { id: string } | undefined;

  if (!delivered) {
    return { created: false, transactionId: null };
  }

  // Unique check: at most one referral reward per referred user
  const existing = db.prepare(`
    SELECT transaction_id FROM reward_transactions
    WHERE referred_user_id = ? AND transaction_type = 'REFERRAL_EARN'
  `).get(referredUserId) as { transaction_id: string } | undefined;

  if (existing) {
    return { created: false, transactionId: existing.transaction_id };
  }

  const txId = generateId('ref');
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO reward_transactions (
      id, transaction_id, customer_id, order_id, referred_user_id,
      points, transaction_type, status, created_at, notes
    ) VALUES (?, ?, ?, ?, ?, ?, 'REFERRAL_EARN', 'PENDING', ?, ?)
  `).run(
    generateId('rt'),
    txId,
    referrerId,
    delivered.id,
    referredUserId,
    REFERRAL_REWARD_POINTS,
    now,
    `Referral reward for ${referredUser.name} completing first delivered order`
  );

  createNotification(db, {
    userId: referrerId,
    category: 'REWARDS',
    title: 'Referral reward pending review',
    message: `${referredUser.name} completed their first delivery! +${REFERRAL_REWARD_POINTS} points are awaiting administrator approval.`,
    linkTab: 'rewards',
    linkRefId: txId,
  });

  return { created: true, transactionId: txId };
}

export function applyReferralCode(
  db: DatabaseSync,
  user: AuthUser,
  codeInput: string
): { referrerName: string } {
  const code = codeInput.trim().toUpperCase();
  if (!code) {
    throw new ServiceError(400, 'Please enter a referral code.');
  }

  const currentUser = db.prepare(`
    SELECT id, referred_by_user_id, referral_code FROM users WHERE id = ?
  `).get(user.id) as { id: string; referred_by_user_id: string | null; referral_code: string } | undefined;

  if (!currentUser) {
    throw new ServiceError(404, 'Account not found.');
  }

  if (currentUser.referred_by_user_id) {
    throw new ServiceError(409, 'A referral code has already been applied to your account.');
  }

  if (currentUser.referral_code === code) {
    writeAuditLog(db, {
      actorId: user.id,
      actorRole: user.role,
      action: 'SELF_REFERRAL_ATTEMPT',
      targetType: 'user',
      targetId: user.id,
      details: { code },
      suspicious: true,
    });
    throw new ServiceError(400, 'You cannot apply your own referral code.');
  }

  const referrer = db.prepare(`
    SELECT id, name FROM users WHERE referral_code = ?
  `).get(code) as { id: string; name: string } | undefined;

  if (!referrer) {
    throw new ServiceError(404, 'Referral code not found.');
  }

  // Prevent mutual referral loops (A refers B while B already referred A)
  const referrerRow = db.prepare(`SELECT referred_by_user_id FROM users WHERE id = ?`).get(referrer.id) as {
    referred_by_user_id: string | null;
  };
  if (referrerRow?.referred_by_user_id === user.id) {
    throw new ServiceError(400, 'Mutual referral loop is not allowed.');
  }

  db.prepare(`UPDATE users SET referred_by_user_id = ? WHERE id = ?`).run(referrer.id, user.id);

  // If the customer already has a delivered order, qualify the referral into PENDING right away
  qualifyReferralRewardIfEligible(db, user.id);

  return { referrerName: referrer.name };
}

export function reviewRewardTransaction(
  db: DatabaseSync,
  params: {
    transactionId: string;
    adminUser: AuthUser;
    decision: 'APPROVED' | 'REJECTED';
    reason: string;
  }
): { transactionId: string; status: string } {
  if (!hasPermission(params.adminUser.role, 'approve_rewards')) {
    writeAuditLog(db, {
      actorId: params.adminUser.id,
      actorRole: params.adminUser.role,
      action: 'UNAUTHORIZED_REWARD_REVIEW',
      targetType: 'reward_transaction',
      targetId: params.transactionId,
      details: { decision: params.decision },
      suspicious: true,
    });
    throw new ServiceError(403, 'You do not have permission to review rewards.');
  }

  const cleanReason = params.reason.trim();
  if (params.decision === 'REJECTED' && cleanReason.length < 3) {
    throw new ServiceError(400, 'Please provide a rejection reason (at least 3 characters).');
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const tx = db.prepare(`
      SELECT id, transaction_id, customer_id, order_id, points, transaction_type, status
      FROM reward_transactions
      WHERE transaction_id = ?
    `).get(params.transactionId) as
      | {
          id: string;
          transaction_id: string;
          customer_id: string;
          order_id: string | null;
          points: number;
          transaction_type: string;
          status: string;
        }
      | undefined;

    if (!tx) {
      throw new ServiceError(404, 'Reward transaction not found.');
    }

    // Critical anti-self-approval rule
    if (tx.customer_id === params.adminUser.id) {
      writeAuditLog(db, {
        actorId: params.adminUser.id,
        actorRole: params.adminUser.role,
        action: 'SELF_APPROVAL_BLOCKED',
        targetType: 'reward_transaction',
        targetId: tx.transaction_id,
        details: { decision: params.decision },
        suspicious: true,
      });
      throw new ServiceError(403, 'Administrators cannot approve or reject their own reward transactions.');
    }

    // Idempotency: prevent double-approval or approving already-reviewed transactions
    if (tx.status !== 'PENDING') {
      throw new ServiceError(409, `Reward transaction is already ${tx.status}.`);
    }

    // Verify underlying order is still DELIVERED (not cancelled) for ORDER_EARN
    if (params.decision === 'APPROVED' && tx.transaction_type === 'ORDER_EARN' && tx.order_id) {
      const ord = db.prepare(`SELECT status, payment_status FROM orders WHERE id = ?`).get(tx.order_id) as
        | { status: string; payment_status: string }
        | undefined;
      if (!ord || ord.status !== 'DELIVERED') {
        throw new ServiceError(409, 'Underlying order is not in DELIVERED status.');
      }
    }

    const now = new Date().toISOString();
    const reasonText =
      params.decision === 'APPROVED'
        ? cleanReason || 'Verified delivery and payment'
        : cleanReason;

    db.prepare(`
      UPDATE reward_transactions
      SET status = ?, reviewed_at = ?, reviewed_by = ?, rejection_reason = ?
      WHERE transaction_id = ? AND status = 'PENDING'
    `).run(
      params.decision,
      now,
      params.adminUser.id,
      params.decision === 'REJECTED' ? reasonText : null,
      tx.transaction_id
    );

    writeAuditLog(db, {
      actorId: params.adminUser.id,
      actorRole: params.adminUser.role,
      action: params.decision === 'APPROVED' ? 'REWARD_APPROVED' : 'REWARD_REJECTED',
      targetType: 'reward_transaction',
      targetId: tx.transaction_id,
      details: {
        customerId: tx.customer_id,
        points: tx.points,
        reason: reasonText,
      },
    });

    if (params.decision === 'APPROVED') {
      createNotification(db, {
        userId: tx.customer_id,
        category: 'REWARDS',
        title: 'Your reward has been approved. Your points are now available!',
        message: `+${tx.points} BellisTrips points were verified and added to your spendable wallet.`,
        linkTab: 'rewards',
        linkRefId: tx.transaction_id,
      });
    } else {
      createNotification(db, {
        userId: tx.customer_id,
        category: 'REWARDS',
        title: 'Your reward request needs further review.',
        message: `Reward ${tx.transaction_id} was declined: ${reasonText}`,
        linkTab: 'rewards',
        linkRefId: tx.transaction_id,
      });
    }

    db.exec('COMMIT;');
    return { transactionId: tx.transaction_id, status: params.decision };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function reverseRewardTransaction(
  db: DatabaseSync,
  params: {
    transactionId: string;
    adminUser: AuthUser;
    reason: string;
  }
): { reversalTransactionId: string } {
  if (!hasPermission(params.adminUser.role, 'reverse_rewards')) {
    throw new ServiceError(403, 'You do not have permission to reverse rewards.');
  }

  const cleanReason = params.reason.trim();
  if (cleanReason.length < 3) {
    throw new ServiceError(400, 'Please enter a reversal reason (at least 3 characters).');
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const tx = db.prepare(`
      SELECT id, transaction_id, customer_id, order_id, points, transaction_type, status
      FROM reward_transactions
      WHERE transaction_id = ?
    `).get(params.transactionId) as
      | {
          id: string;
          transaction_id: string;
          customer_id: string;
          order_id: string | null;
          points: number;
          transaction_type: string;
          status: string;
        }
      | undefined;

    if (!tx) {
      throw new ServiceError(404, 'Reward transaction not found.');
    }

    if (tx.status !== 'APPROVED' || tx.points <= 0) {
      throw new ServiceError(409, 'Only approved positive reward entries can be reversed.');
    }

    const now = new Date().toISOString();
    const reversalId = generateId('rev');

    // Mark original as REVERSED (preserving immutable history)
    db.prepare(`
      UPDATE reward_transactions
      SET status = 'REVERSED', reviewed_at = ?, reviewed_by = ?, rejection_reason = ?
      WHERE transaction_id = ?
    `).run(now, params.adminUser.id, cleanReason, tx.transaction_id);

    // Insert explicit negative REVERSAL ledger entry
    db.prepare(`
      INSERT INTO reward_transactions (
        id, transaction_id, customer_id, order_id, referred_user_id,
        points, transaction_type, status, created_at, reviewed_at, reviewed_by, rejection_reason, notes
      ) VALUES (?, ?, ?, ?, NULL, ?, 'REVERSAL', 'APPROVED', ?, ?, ?, ?, ?)
    `).run(
      generateId('rt'),
      reversalId,
      tx.customer_id,
      tx.order_id,
      -Math.abs(tx.points),
      now,
      now,
      params.adminUser.id,
      cleanReason,
      `Reversal of ${tx.transaction_id}: ${cleanReason}`
    );

    writeAuditLog(db, {
      actorId: params.adminUser.id,
      actorRole: params.adminUser.role,
      action: 'REWARD_REVERSED',
      targetType: 'reward_transaction',
      targetId: tx.transaction_id,
      details: {
        reversalTransactionId: reversalId,
        customerId: tx.customer_id,
        pointsReversed: tx.points,
        reason: cleanReason,
      },
    });

    createNotification(db, {
      userId: tx.customer_id,
      category: 'REWARDS',
      title: 'Reward adjustment notice',
      message: `${tx.points} points from ${tx.transaction_id} were reversed: ${cleanReason}`,
      linkTab: 'rewards',
      linkRefId: reversalId,
    });

    db.exec('COMMIT;');
    return { reversalTransactionId: reversalId };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export const REWARD_REDEEM_TIERS = [
  { id: 'tier_10', points: 10, kshValue: 30, minOrder: 100, label: 'KSh 30 Meal Voucher' },
  { id: 'tier_20', points: 20, kshValue: 70, minOrder: 150, label: 'KSh 70 Meal Voucher' },
  { id: 'tier_50', points: 50, kshValue: 200, minOrder: 300, label: 'KSh 200 Campus Feast Voucher' },
] as const;

export function redeemPointsForVoucher(
  db: DatabaseSync,
  user: AuthUser,
  tierId: string
): {
  voucherCode: string;
  pointsSpent: number;
  discountValue: number;
  minOrder: number;
  wallet: WalletSummary;
} {
  const tier = REWARD_REDEEM_TIERS.find((t) => t.id === tierId);
  if (!tier) {
    throw new ServiceError(400, 'Invalid reward redemption tier selected.');
  }

  const now = new Date().toISOString();
  const redeemTxId = generateId('rtx');
  const randomSuffix = generateId('').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  const voucherCode = `BT-${randomSuffix}`;

  db.exec('BEGIN IMMEDIATE;');
  try {
    const walletBefore = getCustomerWallet(db, user.id);
    if (walletBefore.availablePoints < tier.points) {
      throw new ServiceError(
        400,
        `You need ${tier.points} approved points to unlock this voucher (currently ${walletBefore.availablePoints} available).`
      );
    }

    db.prepare(`
      INSERT INTO promo_codes (code, discount_type, discount_value, min_order, is_active, description)
      VALUES (?, 'fixed', ?, ?, 1, ?)
    `).run(
      voucherCode,
      tier.kshValue,
      tier.minOrder,
      `Redeemed ${tier.points} pts by ${user.name.split(' ')[0]} · KSh ${tier.kshValue} off KSh ${tier.minOrder}+`
    );

    db.prepare(`
      INSERT INTO reward_transactions (
        id, transaction_id, customer_id, order_id, referred_user_id,
        points, transaction_type, status, created_at, reviewed_at, reviewed_by, notes
      ) VALUES (?, ?, ?, NULL, NULL, ?, 'REDEEM', 'APPROVED', ?, ?, 'system', ?)
    `).run(
      generateId('rt'),
      redeemTxId,
      user.id,
      -tier.points,
      now,
      now,
      `Voucher ${voucherCode} · KSh ${tier.kshValue} off orders KSh ${tier.minOrder}+`
    );

    writeAuditLog(db, {
      actorId: user.id,
      actorRole: user.role,
      action: 'REWARD_REDEEMED',
      targetType: 'promo_code',
      targetId: voucherCode,
      details: { pointsSpent: tier.points, discountValue: tier.kshValue, redeemTxId },
    });

    createNotification(db, {
      userId: user.id,
      category: 'REWARDS',
      title: `Voucher ${voucherCode} unlocked!`,
      message: `You redeemed ${tier.points} points for KSh ${tier.kshValue} instant off orders KSh ${tier.minOrder}+.`,
      linkTab: 'rewards',
      linkRefId: redeemTxId,
    });

    const walletAfter = getCustomerWallet(db, user.id);
    db.exec('COMMIT;');

    return {
      voucherCode,
      pointsSpent: tier.points,
      discountValue: tier.kshValue,
      minOrder: tier.minOrder,
      wallet: walletAfter,
    };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function rejectBalanceTampering(
  db: DatabaseSync,
  actor: AuthUser,
  attemptedPayload: Record<string, unknown>
): never {
  writeAuditLog(db, {
    actorId: actor.id,
    actorRole: actor.role,
    action: 'DIRECT_BALANCE_MODIFICATION_BLOCKED',
    targetType: 'wallet',
    targetId: actor.id,
    details: attemptedPayload,
    suspicious: true,
  });
  throw new ServiceError(403, 'Direct wallet balance modification is forbidden. Points are managed exclusively by verified ledger approvals.');
}
