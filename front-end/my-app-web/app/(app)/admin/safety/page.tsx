import { AdminSafetyView } from '@/features/admin';

type Param = string | string[] | undefined;
const text = (value: Param) => (typeof value === 'string' ? value : undefined);

export default async function AdminSafetyPage({ searchParams }: { searchParams: Promise<{ item?: Param; view?: Param; replaces?: Param }> }) {
  const { item, view, replaces } = await searchParams;
  // The key drops the previous view's error and form when another one opens.
  return <AdminSafetyView key={`${item}:${view}:${replaces}`} itemId={text(item)} creating={view === 'new'} replacesId={text(replaces)} />;
}
