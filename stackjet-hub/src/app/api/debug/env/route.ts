import { NextResponse } from 'next/server';
import { dataDirPathForDebug } from '@/lib/store';
export const runtime = 'nodejs';
export async function GET() {
  const env = process.env;
  return NextResponse.json({ ok: true, port: env.PORT || null, dataDir: dataDirPathForDebug() });
}
