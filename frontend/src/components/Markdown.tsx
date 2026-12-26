// An answer from the model. react-markdown builds React elements and leaves HTML as plain
// text, so nothing in the answer can run. Images are not loaded, and links must be web links.
import type { ComponentProps } from "react";
import ReactMarkdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import { useText } from "../i18n";

// An image address could carry the user's data to another server just by being loaded.
const NOT_ALLOWED = ["img"];

function webLinkOnly(url: string): string | undefined {
  return /^https?:\/\//i.test(url) ? url : undefined;
}

// Adds tables, which plain Markdown does not have. One "~" stays as it is: "~5 years" means "about".
const PLUGINS: Options["remarkPlugins"] = [[remarkGfm, { singleTilde: false }]];

// A wide table scrolls in its own box, so that the chat never scrolls sideways.
function Table({ children }: ComponentProps<"table">) {
  return (
    <div className="table-box" role="region" aria-label={useText().table} tabIndex={0}>
      <table>{children}</table>
    </div>
  );
}

// Made once, not on every render: otherwise each new piece of an answer would build the table
// again, and it would jump back to its left edge.
const COMPONENTS: Components = {
  table: Table,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
};

export function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={PLUGINS}
        disallowedElements={NOT_ALLOWED}
        urlTransform={webLinkOnly}
        components={COMPONENTS}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
