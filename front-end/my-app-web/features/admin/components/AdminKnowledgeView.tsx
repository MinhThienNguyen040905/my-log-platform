'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { KnowledgeArticle, KnowledgeCreateForm, knowledgeKey } from '@/features/knowledge';
import { useAdminAccess } from '../hooks/useAdminAccess';
import styles from '../styles/admin.module.css';
import { AdminKnowledgeList } from './AdminKnowledgeList';
import { AdminPage } from './AdminPage';

const LIST = '/admin/knowledge';
const articleHref = (itemId: string, version: number) => `${LIST}?item=${itemId}&version=${version}`;

interface AdminKnowledgeViewProps {
  /** `?item=&version=`: the opened article. */
  article?: { itemId: string; version: number };
  /** `?view=new`: the form for a new article. */
  creating: boolean;
}

export function AdminKnowledgeView({ article, creating }: AdminKnowledgeViewProps) {
  const { userId, has } = useAdminAccess();
  const router = useRouter();
  const client = useQueryClient();
  const refreshing = useIsFetching({ queryKey: knowledgeKey(userId) }) > 0;
  // Kept here so that going back from an article returns to the same filters.
  const [filter, setFilter] = useState({ status: '', topicCode: '' });
  const canWrite = has('knowledge:write');
  const showForm = creating && canWrite && !article;
  const showList = !article && !showForm;

  return (
    <AdminPage
      section="knowledge"
      onRefresh={showForm ? undefined : () => void client.refetchQueries({ queryKey: knowledgeKey(userId), type: 'active' })}
      refreshing={refreshing}
    >
      {!showList && (
        <Link href={LIST} className={`${styles.button} justify-self-start`}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Về danh sách
        </Link>
      )}
      {showList && <AdminKnowledgeList userId={userId} canWrite={canWrite} filter={filter} onFilter={setFilter} articleHref={articleHref} newHref={`${LIST}?view=new`} />}
      {showForm && (
        <KnowledgeCreateForm userId={userId} onCreated={(created) => router.replace(articleHref(created.itemId, created.version))} />
      )}
      {article && (
        <KnowledgeArticle
          key={`${article.itemId}:${article.version}`}
          {...article}
          userId={userId}
          canWrite={canWrite}
          canReview={has('knowledge:review')}
          onOpenVersion={(version) => router.push(articleHref(article.itemId, version))}
        />
      )}
    </AdminPage>
  );
}
