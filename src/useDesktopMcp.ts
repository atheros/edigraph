import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import type { DesktopReply, DesktopRequest, Editor } from './mcp-desktop.ts';

type McpStatus = {
  enabled: boolean;
  authorizationRequired: boolean;
  running: boolean;
  endpoint: string;
  token: string | null;
  error: string | null;
};

const endpoint = 'http://127.0.0.1:31358/mcp';
const initial: McpStatus = { endpoint, enabled: false, authorizationRequired: true, running: false, token: null, error: null };

export type DesktopMcpSettings = McpStatus & {
  available: boolean;
  busy: boolean;
  setEnabled: (enabled: boolean) => void;
  setAuthorizationRequired: (required: boolean) => void;
};

export function useDesktopMcp(editor: Editor): DesktopMcpSettings {
  const available = isTauri();
  const [status, setStatus] = useState(initial);
  const [busy, setBusy] = useState(available);
  const current = useRef(editor);
  useLayoutEffect(() => { current.current = editor; });
  useEffect(() => {
    if (!available) return;
    let active = true;
    const channel = new Channel<DesktopRequest>(async request => {
      if (!active) return;
      let reply: DesktopReply;
      try {
        const { handleDesktopMcp } = await import('./mcp-desktop.ts');
        if (!active) return;
        reply = await handleDesktopMcp(request, endpoint, {
          snapshot: () => current.current.snapshot(),
          markSaved: key => current.current.markSaved(key),
          inspect: () => current.current.inspect(),
          edit: operation => current.current.edit(operation),
          load: (project, replaceUnsaved) => current.current.load(project, replaceUnsaved),
          print: (job, signal) => current.current.print(job, signal),
        });
      } catch {
        reply = { status: 500, headers: [], body: 'Edigraph could not process the MCP request.' };
      }
      if (active) await invoke('mcp_respond', { id: request.id, reply }).catch(() => undefined);
    });
    void invoke<McpStatus>('mcp_connect', { channel }).then(
      next => { if (active) setStatus(next); },
      error => { if (active) setStatus({ ...initial, error: String(error) }); },
    ).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [available]);

  async function update(command: 'mcp_set_enabled' | 'mcp_set_authorization_required', args: Record<string, boolean>) {
    if (!available || busy) return;
    setBusy(true);
    try {
      setStatus(await invoke<McpStatus>(command, args));
    } catch (error) {
      setStatus(previous => ({ ...previous, error: String(error) }));
    } finally {
      setBusy(false);
    }
  }

  return {
    ...status, available, busy,
    setEnabled: enabled => void update('mcp_set_enabled', { enabled }),
    setAuthorizationRequired: required => void update('mcp_set_authorization_required', { required }),
  };
}
