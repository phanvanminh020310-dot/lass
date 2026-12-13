"use client";

import { useQuery } from "@tanstack/react-query";
import { TimelinePanel } from "@lass/ui";
import { apiFetch } from "@/lib/api";
import type { TimelineDataDto } from "@/lib/doc-types";

export function DocTimelineAside({
  doctype,
  docId,
  token,
}: {
  doctype: string;
  docId: string;
  token: string | null;
}) {
  const timelineQuery = useQuery({
    queryKey: ["doc-timeline", doctype, docId, token],
    enabled: Boolean(token),
    queryFn: () =>
      apiFetch<TimelineDataDto>(`/api/v1/docs/${encodeURIComponent(doctype)}/${docId}/timeline`),
  });

  return (
    <aside className="space-y-4">
      <TimelinePanel
        audit={timelineQuery.data?.data.audit ?? []}
        comments={timelineQuery.data?.data.comments ?? []}
        attachments={timelineQuery.data?.data.attachments ?? []}
        onAddComment={async (body) => {
          await apiFetch(`/api/v1/docs/${encodeURIComponent(doctype)}/${docId}/comments`, {
            method: "POST",
            body: JSON.stringify({ body }),
          });
          await timelineQuery.refetch();
        }}
        onAddAttachment={async (fileName, mimeType, sizeBytes) => {
          await apiFetch(`/api/v1/docs/${encodeURIComponent(doctype)}/${docId}/attachments`, {
            method: "POST",
            body: JSON.stringify({ fileName, mimeType, sizeBytes }),
          });
          await timelineQuery.refetch();
        }}
      />
    </aside>
  );
}
