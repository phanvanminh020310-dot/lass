"use client";

import { History, MessageSquare, Paperclip, Send } from "lucide-react";
import { useState } from "react";
import { Button } from "./button.js";
import { Input, Textarea } from "./input.js";

export interface TimelineAuditItem {
  readonly id: string;
  readonly action: string;
  readonly diff: Readonly<Record<string, { old: unknown; new: unknown }>>;
  readonly createdAt: string;
}

export interface TimelineCommentItem {
  readonly id: string;
  readonly authorName: string;
  readonly body: string;
  readonly createdAt: string;
}

export interface TimelineAttachmentItem {
  readonly id: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly createdAt: string;
}

export interface TimelinePanelProps {
  audit: readonly TimelineAuditItem[];
  comments: readonly TimelineCommentItem[];
  attachments: readonly TimelineAttachmentItem[];
  onAddComment: (body: string) => Promise<void>;
  onAddAttachment: (fileName: string, mimeType: string, sizeBytes: number) => Promise<void>;
}

export function TimelinePanel({
  audit,
  comments,
  attachments,
  onAddComment,
  onAddAttachment,
}: TimelinePanelProps) {
  const [commentBody, setCommentBody] = useState("");
  const [attachmentName, setAttachmentName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submitComment = async () => {
    const trimmed = commentBody.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      await onAddComment(trimmed);
      setCommentBody("");
    } finally {
      setSubmitting(false);
    }
  };

  const submitAttachment = async () => {
    const trimmed = attachmentName.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      await onAddAttachment(trimmed, "application/pdf", 1024);
      setAttachmentName("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div data-testid="timeline-panel" className="space-y-4">
      <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] p-3.5">
        <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text)]">
          <MessageSquare className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span>Bình luận ({comments.length})</span>
        </div>
        <div className="space-y-2">
          <Textarea
            data-testid="timeline-comment-input"
            placeholder="Viết bình luận..."
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            className="min-h-[60px]"
          />
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              data-testid="timeline-comment-submit"
              disabled={submitting || commentBody.trim().length === 0}
              onClick={() => void submitComment()}
            >
              <Send className="h-3 w-3" />
              Gửi bình luận
            </Button>
          </div>
        </div>
        <ul className="mt-3 space-y-2">
          {comments.map((c) => (
            <li
              key={c.id}
              data-testid="timeline-comment-item"
              className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5 text-[12px]"
            >
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text)]">{c.authorName}</span>
                <span className="font-mono">{c.createdAt.slice(0, 16).replace("T", " ")}</span>
              </div>
              <p className="mt-1 text-[var(--text)]">{c.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] p-3.5">
        <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text)]">
          <Paperclip className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span>Tệp đính kèm ({attachments.length})</span>
        </div>
        <div className="flex gap-1.5">
          <Input
            data-testid="timeline-attachment-input"
            placeholder="Tên tệp (vd: hop-dong.pdf)..."
            value={attachmentName}
            onChange={(e) => setAttachmentName(e.target.value)}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="timeline-attachment-submit"
            disabled={submitting || attachmentName.trim().length === 0}
            onClick={() => void submitAttachment()}
          >
            Đính kèm
          </Button>
        </div>
        <ul className="mt-2.5 space-y-1.5">
          {attachments.map((a) => (
            <li
              key={a.id}
              data-testid="timeline-attachment-item"
              className="flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--border)] px-2.5 py-1.5 text-[12px]"
            >
              <span className="truncate font-medium text-[var(--text)]">{a.fileName}</span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {Math.max(1, Math.round(a.sizeBytes / 1024))} KB
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] p-3.5">
        <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text)]">
          <History className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span>Lịch sử thay đổi ({audit.length})</span>
        </div>
        <ul className="space-y-2">
          {audit.map((entry) => (
            <li
              key={entry.id}
              data-testid="timeline-audit-item"
              className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-subtle)] p-2 text-[12px]"
            >
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span className="font-mono uppercase text-[var(--accent)]">{entry.action}</span>
                <span className="font-mono">{entry.createdAt.slice(0, 16).replace("T", " ")}</span>
              </div>
              <dl className="mt-1 space-y-0.5 text-[11px]">
                {Object.entries(entry.diff).map(([field, change]) => (
                  <div key={field} className="flex flex-wrap gap-1">
                    <dt className="font-mono text-[var(--text-muted)]">{field}:</dt>
                    <dd className="text-[var(--text)]">
                      <span className="line-through text-[var(--danger)]">
                        {JSON.stringify(change.old)}
                      </span>{" "}
                      → <span className="text-[var(--success)]">{JSON.stringify(change.new)}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
