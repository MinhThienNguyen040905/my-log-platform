import { AdminSafetyPolicyView, AdminSafetyView } from '@/features/admin';

type Param = string | string[] | undefined;
type Params = Promise<{ item?: Param; policy?: Param; view?: Param; replaces?: Param }>;
const text = (value: Param) => (typeof value === 'string' ? value : undefined);

export default async function AdminSafetyPage({ searchParams }: { searchParams: Params }) {
  const { item, policy, view, replaces } = await searchParams;
  // The keys drop the previous view's error and form when another one opens.
  if (policy || view === 'new-policy') return <AdminSafetyPolicyView key={`${policy}`} policyId={text(policy)} />;
  return <AdminSafetyView key={`${item}:${view}:${replaces}`} itemId={text(item)} creating={view === 'new'} replacesId={text(replaces)} />;
}
