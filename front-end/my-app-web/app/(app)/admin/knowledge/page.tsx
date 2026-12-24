import { AdminKnowledgeView } from '@/features/admin';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Param = string | string[] | undefined;

export default async function AdminKnowledgePage({ searchParams }: { searchParams: Promise<{ item?: Param; version?: Param; view?: Param }> }) {
  const { item, version, view } = await searchParams;
  const number = Number(version ?? 1);
  const article = typeof item === 'string' && UUID.test(item) && Number.isInteger(number) && number > 0
    ? { itemId: item, version: number } : undefined;
  return <AdminKnowledgeView article={article} creating={view === 'new'} />;
}
