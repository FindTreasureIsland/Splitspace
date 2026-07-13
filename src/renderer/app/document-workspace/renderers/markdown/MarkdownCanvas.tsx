import { lazy, Suspense, useMemo } from 'react';
import { MessageCircle, MessageSquare, X } from 'lucide-react';
import type { DocumentAnnotation, DocumentAnnotationDraft } from '../../types';

const MarkdownPreview = lazy(async () => {
  const markdownPreviewModule = await import('@uiw/react-markdown-preview');
  return { default: markdownPreviewModule.default };
});

type MarkdownBlock = {
  type: 'content' | 'blank';
  startLine: number;
  endLine: number;
  content: string;
};

export function getMarkdownStats(markdown: string) {
  return {
    lines: getMarkdownLineCount(markdown),
    characters: markdown.replace(/\s/g, '').length
  };
}

export function getMarkdownLineCount(markdown: string) {
  return Math.max(1, markdown.split(/\r?\n/).length);
}

export function extractMarkdownOutline(markdown: string) {
  return markdown
    .split('\n')
    .map((line, index) => {
      const match = /^(#{1,6})\s+(.+)$/.exec(line.trim());
      if (!match) {
        return null;
      }
      return {
        level: match[1].length,
        text: match[2].replace(/[#*_`]/g, '').trim(),
        line: index + 1
      };
    })
    .filter(Boolean) as Array<{ level: number; text: string; line: number }>;
}

export function MarkdownCanvas({
  tabId,
  title,
  mode,
  markdownValue,
  isWrapEnabled,
  annotations,
  annotationDraft,
  onMarkdownChange,
  onStartAnnotation,
  onDraftChange,
  onCancelDraft,
  onConfirmDraft,
  onRemoveAnnotation
}: {
  tabId: string;
  title: string;
  mode: 'preview' | 'edit';
  markdownValue: string;
  isWrapEnabled: boolean;
  annotations: DocumentAnnotation[];
  annotationDraft: DocumentAnnotationDraft;
  onMarkdownChange: (value: string) => void;
  onStartAnnotation: (tabId: string, lineRange: { startLine: number; endLine: number }) => void;
  onDraftChange: (body: string) => void;
  onCancelDraft: () => void;
  onConfirmDraft: () => void;
  onRemoveAnnotation: (annotationId: string) => void;
}) {
  return (
    <section className="markdown-window-body" aria-label={`${title} Markdown ${mode}`}>
      <div className="markdown-document-scroll">
        {mode === 'edit' ? (
          <textarea
            className={`markdown-editor-textarea ${isWrapEnabled ? 'wrap-enabled' : 'wrap-disabled'}`}
            value={markdownValue}
            wrap={isWrapEnabled ? 'soft' : 'off'}
            onChange={(event) => onMarkdownChange(event.target.value)}
            placeholder="点击打开按钮选择 Markdown 文档，也可以先在这里输入内容。"
            aria-label={`${title} Markdown 编辑器`}
          />
        ) : (
          <ContinuousMarkdownPreview
            tabId={tabId}
            markdown={markdownValue}
            isWrapEnabled={isWrapEnabled}
            annotations={annotations}
            annotationDraft={annotationDraft}
            onStartAnnotation={onStartAnnotation}
            onDraftChange={onDraftChange}
            onCancelDraft={onCancelDraft}
            onConfirmDraft={onConfirmDraft}
            onRemoveAnnotation={onRemoveAnnotation}
          />
        )}
      </div>
    </section>
  );
}

function ContinuousMarkdownPreview({
  tabId,
  markdown,
  isWrapEnabled,
  annotations,
  annotationDraft,
  onStartAnnotation,
  onDraftChange,
  onCancelDraft,
  onConfirmDraft,
  onRemoveAnnotation
}: {
  tabId: string;
  markdown: string;
  isWrapEnabled: boolean;
  annotations: DocumentAnnotation[];
  annotationDraft: DocumentAnnotationDraft;
  onStartAnnotation: (tabId: string, lineRange: { startLine: number; endLine: number }) => void;
  onDraftChange: (body: string) => void;
  onCancelDraft: () => void;
  onConfirmDraft: () => void;
  onRemoveAnnotation: (annotationId: string) => void;
}) {
  const paragraphs = useMemo(() => splitMarkdownBlocks(markdown), [markdown]);

  return (
    <div className={`continuous-markdown-preview ${isWrapEnabled ? 'wrap-enabled' : 'wrap-disabled'}`}>
      <article className="markdown-continuous-document">
        {paragraphs.map((paragraph) => {
          const paragraphAnnotations = paragraph.type === 'content'
            ? annotations.filter((annotation) => annotation.lineRange.startLine === paragraph.startLine && annotation.lineRange.endLine === paragraph.endLine)
            : [];
          const paragraphDraft = paragraph.type === 'content' && annotationDraft && annotationDraft.lineRange.startLine === paragraph.startLine && annotationDraft.lineRange.endLine === paragraph.endLine
              ? annotationDraft
              : null;

          return (
            <MarkdownParagraphPreview
              key={`${tabId}-${paragraph.startLine}-${paragraph.endLine}`}
              paragraph={paragraph}
              annotations={paragraphAnnotations}
              annotationDraft={paragraphDraft}
              onStartAnnotation={() => {
                if (paragraph.type === 'content') {
                  onStartAnnotation(tabId, { startLine: paragraph.startLine, endLine: paragraph.endLine });
                }
              }}
              onDraftChange={onDraftChange}
              onCancelDraft={onCancelDraft}
              onConfirmDraft={onConfirmDraft}
              onRemoveAnnotation={onRemoveAnnotation}
            />
          );
        })}
      </article>
    </div>
  );
}

function MarkdownParagraphPreview({
  paragraph,
  annotations,
  annotationDraft,
  onStartAnnotation,
  onDraftChange,
  onCancelDraft,
  onConfirmDraft,
  onRemoveAnnotation
}: {
  paragraph: MarkdownBlock;
  annotations: DocumentAnnotation[];
  annotationDraft: DocumentAnnotationDraft;
  onStartAnnotation: () => void;
  onDraftChange: (body: string) => void;
  onCancelDraft: () => void;
  onConfirmDraft: () => void;
  onRemoveAnnotation: (annotationId: string) => void;
}) {
  const visibleAnnotations = annotationDraft?.annotationId
    ? annotations.filter((annotation) => annotation.id !== annotationDraft.annotationId)
    : annotations;
  const lineNumbers = Array.from({ length: paragraph.endLine - paragraph.startLine + 1 }, (_, index) => paragraph.startLine + index);

  return (
    <section
      className={`markdown-paragraph-preview ${paragraph.type === 'blank' ? 'blank' : ''}`}
      aria-label={`Markdown ${formatLineRange(paragraph)}`}
      data-source-line-start={paragraph.startLine}
      data-source-line-end={paragraph.endLine}
    >
      <div className="markdown-line-gutter-block" aria-hidden="true">
        {lineNumbers.map((lineNumber) => <span key={lineNumber} id={`md-line-${lineNumber}`}>{lineNumber}</span>)}
      </div>
      <div className="markdown-paragraph-body">
        {paragraph.type === 'content' ? (
          <>
            <button
              type="button"
              className="paragraph-annotation-button"
              onClick={onStartAnnotation}
              aria-label={`批注 ${formatLineRange(paragraph)}`}
              title={`批注 ${formatLineRange(paragraph)}`}
            >
              批注
            </button>
            <div className="file-markdown-block-body splitspace-md-editor-preview" data-color-mode="light">
              <Suspense fallback={<div className="markdown-preview-loading">正在加载 Markdown 预览…</div>}>
                <MarkdownPreview source={paragraph.content} />
              </Suspense>
            </div>
          </>
        ) : (
          <div className="markdown-blank-line" aria-hidden="true" />
        )}
        {annotationDraft ? (
          <PreviewAnnotationDraftEditor
            draft={annotationDraft}
            onBodyChange={onDraftChange}
            onCancel={onCancelDraft}
            onConfirm={onConfirmDraft}
          />
        ) : null}
        {visibleAnnotations.length > 0 && (
          <div className="paragraph-annotations">
            {visibleAnnotations.map((annotation) => (
              <InlineAnnotationCard key={annotation.id} annotation={annotation} onRemove={onRemoveAnnotation} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function InlineAnnotationCard({ annotation, onRemove }: { annotation: DocumentAnnotation; onRemove: (annotationId: string) => void }) {
  return (
    <div className="inline-annotation-card" role="note">
      <div className="fvp-annotation-marker-head">
        <span className="fvp-annotation-title">
          <MessageCircle size={13} /> 批注
        </span>
        <span className="fvp-annotation-marker-tools">
          <code>{formatLineRangeWithCount(annotation.lineRange)}</code>
          <button type="button" className="fvp-annotation-remove" onClick={() => onRemove(annotation.id)} aria-label="删除批注">
            <X size={11} />
          </button>
        </span>
      </div>
      <p>{annotation.body}</p>
      <small>{annotation.createdAt}</small>
    </div>
  );
}

function PreviewAnnotationDraftEditor({
  draft,
  onBodyChange,
  onCancel,
  onConfirm
}: {
  draft: NonNullable<DocumentAnnotationDraft>;
  onBodyChange: (body: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fvp-annotation-draft fvp-annotation-draft-inline" role="region" aria-label="Markdown 预览批注">
      <div className="fvp-annotation-draft-head">
        <span className="fvp-annotation-title">
          <MessageSquare size={13} />
          {draft.annotationId ? '编辑批注' : 'Markdown 预览批注'}
        </span>
        <code>{formatLineRangeWithCount(draft.lineRange)}</code>
      </div>
      <textarea
        className="fvp-annotation-draft-input"
        value={draft.body}
        onChange={(event) => onBodyChange(event.target.value)}
        placeholder="写下你想让 AI 注意的问题或要求"
      />
      <div className="fvp-annotation-draft-actions">
        <button type="button" className="ghost fvp-action-btn" onClick={onCancel}>取消</button>
        <button type="button" className="fvp-annotation-submit" disabled={!draft.body.trim()} onClick={onConfirm}>
          {draft.annotationId ? '保存修改' : '注释'}
        </button>
      </div>
    </div>
  );
}

function splitMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.split(/\r?\n/);
  const blocks: MarkdownBlock[] = [];
  let blockStart = 0;
  let cursor = 0;

  const pushContentBlock = (endExclusive: number) => {
    if (endExclusive <= blockStart) {
      return;
    }
    const content = lines.slice(blockStart, endExclusive).join('\n').trim();
    if (!content) {
      return;
    }
    blocks.push({ type: 'content', startLine: blockStart + 1, endLine: endExclusive, content });
  };

  while (cursor < lines.length) {
    const isBlankLine = lines[cursor].trim() === '';
    if (isBlankLine) {
      pushContentBlock(cursor);
      blocks.push({ type: 'blank', startLine: cursor + 1, endLine: cursor + 1, content: '' });
      blockStart = cursor + 1;
    }
    cursor += 1;
  }

  pushContentBlock(lines.length);

  return blocks.length > 0 ? blocks : [{ type: 'blank', startLine: 1, endLine: 1, content: '' }];
}

function formatLineRange(lineRange: { startLine: number; endLine: number }) {
  return lineRange.startLine === lineRange.endLine ? `L${lineRange.startLine}` : `L${lineRange.startLine}-L${lineRange.endLine}`;
}

function formatLineRangeWithCount(lineRange: { startLine: number; endLine: number }) {
  const selectedLineCount = Math.max(1, lineRange.endLine - lineRange.startLine + 1);
  return `${formatLineRange(lineRange)} · ${selectedLineCount} 行`;
}
