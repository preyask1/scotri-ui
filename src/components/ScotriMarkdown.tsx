// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import Markdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Element, ElementContent } from "hast";
import { MermaidDiagram, PendingDiagram } from "./MermaidDiagram";
import { PENDING_MERMAID } from "../streamingBlocks";
import { QuestionCard } from "./QuestionCard";
import { parseQuestion } from "./questions";
import { createContext, memo, useContext, useRef } from "react";
import { richFromNode } from "../clipboard";
import { CopyButton } from "./CopyButton";
import { externalHost, isSafeImageSrc } from "../markdownSafety";
import { platformMapHref } from "../platformMapLinks";
import { isPlatformMapHref } from "../platformMapPath";

/** True inside a fenced block: its code is source, never linked. */
const InBlock = createContext(false);

function CodeBlock({ node, children, ...rest }: React.ComponentProps<"pre"> & { node?: Element }) {
  const code = node?.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
  const classes = code?.properties.className;
  const language = Array.isArray(classes) ? String(classes.find((c) => String(c).startsWith("language-")) ?? "").replace("language-", "") : "";
  const source = code ? textOf(code.children).replace(/\n$/, "") : "";
  return (
    <div className="not-prose my-4 overflow-hidden rounded-xl border border-line bg-sunken">
      <div className="flex items-center justify-between border-b border-line px-3 py-1 text-[11px] text-muted">
        <span className="font-mono uppercase tracking-wide">{language || "text"}</span>
        <CopyButton text={source} label="Copy" />
      </div>
      {/* a scrolling box must be reachable by keyboard so a long line can be read */}
      <pre {...rest} tabIndex={0} className="m-0 overflow-x-auto p-4 font-mono text-[12.5px] leading-relaxed text-fg">
        <InBlock.Provider value={true}>{children}</InBlock.Provider>
      </pre>
    </div>
  );
}

function textOf(nodes: ElementContent[]): string {
  return nodes.map((n) => (n.type === "text" ? n.value : n.type === "element" ? textOf(n.children) : "")).join("");
}

/** The source of a fence in `language`, or null for any other <pre>. */
function fenceSource(pre: Element | undefined, language: string): string | null {
  const code = pre?.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
  const classes = code?.properties.className;
  if (!code || !Array.isArray(classes) || !classes.includes(`language-${language}`)) return null;
  return textOf(code.children).replace(/\n$/, "");
}

function MdTable({ children, ...rest }: React.ComponentProps<"table"> & { node?: Element }) {
  const ref = useRef<HTMLTableElement>(null);
  const { node: _node, ...props } = rest;
  return (
    <div className="md-table not-prose group/table relative my-4 rounded-xl border border-line" data-rich-copy>
      <div data-no-copy className="absolute right-1.5 top-1.5 z-10 text-[11px] text-muted opacity-0 transition-opacity focus-within:opacity-100 group-hover/table:opacity-100">
        <CopyButton
          text=""
          label="Copy table"
          className="bg-surface/90 shadow-card backdrop-blur"
          getRich={() => richFromNode(ref.current!)}
        />
      </div>
      <div className="overflow-x-auto" tabIndex={0}>
        <table
          {...props}
          ref={ref}
          className="w-full min-w-[34rem] border-collapse text-[13px] [&_td]:align-top [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-2 [&_th]:bg-fg/[0.04] [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold"
        >
          {children}
        </table>
      </div>
    </div>
  );
}

/** A header cell with no text gets a name for screen readers. */
function MdTh({ node: _node, children, ...props }: React.ComponentProps<"th"> & { node?: Element }) {
  const empty = children === undefined || children === null || (Array.isArray(children) && children.length === 0);
  return <th {...props}>{empty ? <span className="sr-only">(blank)</span> : children}</th>;
}

/** An image from this origin (or data:/blob:) is shown; any other is a link with its host, never loaded. */
function MdImg({ node: _node, src, alt, ...props }: React.ComponentProps<"img"> & { node?: Element }) {
  const source = typeof src === "string" ? src : undefined;
  if (isSafeImageSrc(source)) return <img {...props} src={source} alt={alt ?? ""} />;
  if (!source) return alt ? <span>{alt}</span> : null;
  const host = externalHost(source);
  return (
    <a href={source} target="_blank" rel="noopener noreferrer nofollow" title={source}>
      {alt ? `Image: ${alt}` : "Image"}
      {host && <span className="text-muted"> ({host})</span>}
    </a>
  );
}

/**
 * A link to another host opens in a new tab, with no opener and no referrer, and names that host. A link to
 * this app's platform map also opens in a new tab, so the answer stays where it was.
 */
function MdLink({ node: _node, href, children, ...props }: React.ComponentProps<"a"> & { node?: Element }) {
  const host = externalHost(href);
  if (!host) {
    if (isPlatformMapHref(href)) {
      // same origin and session cookie as MdCode's map links: nothing to hide from it
      return <a {...props} href={href} target="_blank" rel="noopener">{children}</a>;
    }
    return <a {...props} href={href}>{children}</a>;
  }
  return (
    <a {...props} href={href} target="_blank" rel="noopener noreferrer nofollow" title={href}>
      {children}
    </a>
  );
}

/**
 * Inline code naming a table (`acme_prod.gold.x`, `gold_table:x`) links to it in the platform map's lineage
 * explorer, in a new tab, so a reader can see what feeds it and what it reaches without leaving the answer.
 */
function MdCode({ node: _node, children, ...props }: React.ComponentProps<"code"> & { node?: Element }) {
  const inBlock = useContext(InBlock);
  const target = !inBlock && typeof children === "string" ? platformMapHref(children) : null;
  if (!target) return <code {...props}>{children}</code>;
  return (
    <a
      href={target}
      target="_blank"
      // The map is a route of this app and signs in with the same session cookie: nothing to hand over.
      rel="noopener"
      title="Open in the platform map: what feeds this table and what it reaches"
      // the code's own colour, not the prose link teal: teal means "this was checked" (Scotri brand, Colour)
      className="text-fg underline decoration-muted decoration-dotted underline-offset-4 hover:decoration-solid"
    >
      <code {...props}>{children}</code>
    </a>
  );
}

const components: Components = {
  // the page already has its h1 (the conversation title): an answer's top heading is a level below it
  h1: ({ node: _node, ...props }) => <h2 {...props} />,
  table: MdTable,
  th: MdTh,
  img: MdImg,
  a: MdLink,
  code: MdCode,
  pre({ node, children, ...rest }) {
    const mermaid = fenceSource(node, "mermaid");
    if (mermaid !== null) return <MermaidDiagram source={mermaid} />;
    const pending = fenceSource(node, PENDING_MERMAID);
    if (pending !== null) return <PendingDiagram source={pending} />;
    const question = fenceSource(node, "scotri-question");
    const parsed = question !== null ? parseQuestion(question) : null;
    if (parsed) return <QuestionCard question={parsed} />;
    return <CodeBlock node={node} {...rest}>{children}</CodeBlock>;
  },
};

/**
 * The app's markdown renderer: GFM, plus ```mermaid fences drawn as diagrams (the er-diagram skill)
 * and ```scotri-question fences drawn as choice cards (answered through QuestionsContext).
 */
/** Memoized: the text is the only prop, so an unchanged answer is not parsed again on every re-render. */
export const ScotriMarkdown = memo(function ScotriMarkdown({ children }: { children: string }) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={components}>
      {children}
    </Markdown>
  );
});
