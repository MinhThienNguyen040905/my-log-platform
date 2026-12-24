'use client';

import { AdminKnowledgePanel } from '@/features/knowledge';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { AdminPage } from './AdminPage';

export function AdminKnowledgeView() {
  const { has } = useAdminAccess();
  return (
    <AdminPage section="knowledge">
      <AdminKnowledgePanel canWrite={has('knowledge:write')} canReview={has('knowledge:review')} />
    </AdminPage>
  );
}
