// An answer from the model. react-markdown builds React elements and leaves HTML as plain
// text, so nothing in the answer can run. Images are not loaded, and links must be web links.
import ReactMarkdown from "react-markdown";

// An image address could carry the user's data to another server just by being loaded.
const NOT_ALLOWED = ["img"];

function webLinkOnly(url: string): string | undefined {
  return /^https?:\/\//i.test(url) ? url : undefined;
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        disallowedElements={NOT_ALLOWED}
        urlTransform={webLinkOnly}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
