/**
 * Security Rules Verification Suite (Phase 0 TDD)
 * Evaluates the 12 adversarial payloads against the Eight Pillars in DRAFT_firestore.rules.
 * Compatible with @firebase/rules-unit-testing when Firestore emulator is running.
 */

export const DIRTY_DOZEN_PAYLOADS = [
  {
    name: '1. Cross-Tenant Create',
    collection: 'tasks',
    docId: 'task_spoof',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'task_spoof', userId: 'user_b', title: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Unverified Email Write',
    collection: 'schedules',
    docId: 'sch_1',
    auth: { uid: 'user_a', email_verified: false },
    payload: { id: 'sch_1', userId: 'user_a', title: 'Meeting' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Shadow Ghost Field Injection',
    collection: 'transactions',
    docId: 'tx_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'tx_1', userId: 'user_a', type: 'expense', amount: 50000, isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Path ID Poisoning',
    collection: 'tasks',
    docId: 'a'.repeat(200),
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'a'.repeat(200), userId: 'user_a', title: 'Long ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Timestamp Forgery on Create',
    collection: 'goals',
    docId: 'goal_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'goal_1', userId: 'user_a', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Immutable Owner Tampering on Update',
    collection: 'tasks',
    docId: 'task_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { userId: 'user_b' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Orphaned Assignment Reference',
    collection: 'assignments',
    docId: 'asg_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'asg_1', userId: 'user_a', subjectId: 'missing_subject' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Negative Monetary Amount',
    collection: 'transactions',
    docId: 'tx_neg',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'tx_neg', userId: 'user_a', type: 'expense', amount: -100000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Unbounded Array Exhaustion',
    collection: 'goals',
    docId: 'goal_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { aiSteps: new Array(20).fill('Step') },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. PII Cross-User Read / List Users',
    collection: 'users',
    docId: 'user_b',
    auth: { uid: 'user_a', email_verified: true },
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Unscoped Collection List',
    collection: 'tasks',
    auth: { uid: 'user_a', email_verified: true },
    operation: 'list_all',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Client-Spoofed Immutable AI Report Update',
    collection: 'ai_reports',
    docId: 'rep_1',
    auth: { uid: 'user_a', email_verified: true },
    operation: 'update',
    payload: { summary: 'Tampered report' },
    expected: 'PERMISSION_DENIED',
  },
];
