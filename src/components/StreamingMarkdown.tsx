// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { memo } from "react";
import { holdOpenDiagram, splitBlocks } from "../streamingBlocks";
import { ScotriMarkdown } from "./ScotriMarkdown";

// Below this a whole re-render is cheap and keeps spacing identical to the finished answer.
const SPLIT_AFTER_CHARS = 3000;

const Block = memo(function Block({ text }: { text: string }) {
  return <ScotriMarkdown>{text}</ScotriMarkdown>;
});

/**
 * The answer so far. A long one is rendered block by block, so only the last block is parsed again
 * as text arrives; the finished blocks are kept. A preview only: the stored answer replaces it.
 * A diagram whose fence is still open shows as its source; it is drawn once the fence closes.
 */
export function StreamingMarkdown({ children }: { children: string }) {
  const text = holdOpenDiagram(children);
  if (text.length < SPLIT_AFTER_CHARS) return <ScotriMarkdown>{text}</ScotriMarkdown>;
  return (
    <>
      {splitBlocks(text).map((block, i) => (
        <Block key={i} text={block} />
      ))}
    </>
  );
}
