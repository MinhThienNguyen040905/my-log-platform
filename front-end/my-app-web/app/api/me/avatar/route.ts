import { accountProxy } from '@/features/user/api/proxy';

export function PUT(request: Request) { return accountProxy(request, '/me/avatar'); }
export function DELETE(request: Request) { return accountProxy(request, '/me/avatar'); }
