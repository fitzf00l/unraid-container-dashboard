import { NextRequest, NextResponse } from 'next/server';
import { dockerClient } from '@/lib/docker/docker-client';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const tail = parseInt(searchParams.get('tail') || '100', 10);

  if (id.startsWith('demo-')) {
    const timestamp = new Date().toISOString();
    return NextResponse.json({
      logs: `[${timestamp}] [INFO] Container initialized successfully.
[${timestamp}] [INFO] Listening on 0.0.0.0 and ready for incoming connections.
[${timestamp}] [INFO] Healthcheck probe status: OK (200 in 12ms)
[${timestamp}] [INFO] Database pool connected: 5 active connections.
[${timestamp}] [DEBUG] Worker thread synced cache and updated state.
[${timestamp}] [INFO] WebUI operational and responding to requests.`,
    });
  }

  const logs = await dockerClient.getContainerLogs(id, tail);
  return NextResponse.json({ logs });
}
