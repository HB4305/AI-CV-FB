// The CV as a PDF. Loaded only when the user exports, because the library is large.
import { Document, Font, Link, Page, pdf, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
// .ttf and not .woff2: fontkit cannot put a part of a .woff2 font into a PDF.
import bold from "computer-modern/fonts/cmu-serif-700-roman.ttf?url";
import boldItalic from "computer-modern/fonts/cmu-serif-700-italic.ttf?url";
import italic from "computer-modern/fonts/cmu-serif-500-italic.ttf?url";
import roman from "computer-modern/fonts/cmu-serif-500-roman.ttf?url";
import type { CvDraft, Entry } from "../api/types";
import { GAP, MARGIN, SIZE } from "./layout";
import { toSpans } from "./richText";

Font.register({
  family: "CMU Serif",
  fonts: [
    { src: roman },
    { src: italic, fontStyle: "italic" },
    { src: bold, fontWeight: 700 },
    { src: boldItalic, fontWeight: 700, fontStyle: "italic" },
  ],
});
// Words are never broken at the end of a line: a program that reads CVs could not join them.
Font.registerHyphenationCallback((word) => [word]);

const size = ([fontSize, line]: readonly [number, number]): Style => ({
  fontSize,
  lineHeight: line / fontSize,
});
const BOLD: Style = { fontWeight: 700 };
const JUSTIFY: Style = { textAlign: "justify" };

function Rich({ text }: { text: string }) {
  return toSpans(text).map((span, index) =>
    span.url ? (
      <Link key={index} src={span.url} style={{ color: "black", textDecoration: "underline" }}>
        {span.text}
      </Link>
    ) : (
      <Text
        key={index}
        style={{ fontWeight: span.bold ? 700 : undefined, fontStyle: span.italic && "italic" }}
      >
        {span.text}
      </Text>
    ),
  );
}

function EntryView({ entry, education }: { entry: Entry; education?: true }) {
  const { name, date, meta, bullets } = entry;
  return (
    <View style={{ marginTop: education ? 0 : GAP.entry }}>
      {/* A heading never stands alone at the end of a page. */}
      <View wrap={false} minPresenceAhead={bullets.length ? 30 : 0}>
        {(name || date) && (
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            <Text style={{ flex: 1, ...size(education ? SIZE.body : SIZE.entry), ...BOLD }}>
              <Rich text={name} />
            </Text>
            <Text
              style={
                education
                  ? size(SIZE.body)
                  : // Smaller letters, moved down onto the same baseline as the name.
                    { ...size(SIZE.date), ...BOLD, position: "relative", top: 0.9 }
              }
            >
              <Rich text={date} />
            </Text>
          </View>
        )}
        {meta.text && (
          <Text
            style={
              education
                ? { ...size(SIZE.body), marginTop: GAP.detail }
                : { ...size(SIZE.meta), marginTop: GAP.meta }
            }
          >
            <Rich text={meta.text} />
          </Text>
        )}
      </View>
      {bullets.length > 0 && (
        <View style={{ marginTop: GAP.bullets }}>
          {bullets.map(({ text }, index) => (
            <View
              key={index}
              wrap={false}
              style={{ flexDirection: "row", marginBottom: GAP.line, ...size(SIZE.body) }}
            >
              {/* Smaller than the text, and moved down to the middle of the small letters. */}
              <Text style={{ width: GAP.indent, ...size([7, SIZE.body[1]]), position: "relative", top: 1.9 }}>
                •
              </Text>
              <Text style={{ flex: 1, ...JUSTIFY }}>
                <Rich text={text} />
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function CvDocument({ cv }: { cv: CvDraft }) {
  return (
    <Document title={`CV - ${cv.name}`} author={cv.name}>
      <Page
        size="A4"
        style={{
          fontFamily: "CMU Serif",
          ...size(SIZE.body),
          paddingHorizontal: MARGIN.side,
          paddingTop: MARGIN.top,
          paddingBottom: MARGIN.bottom,
        }}
      >
        <View style={{ textAlign: "center", marginBottom: GAP.header }}>
          <Text style={{ ...size(SIZE.name), ...BOLD }}>{cv.name}</Text>
          {cv.headline.text && (
            <Text style={{ ...size(SIZE.headline), ...BOLD, marginTop: GAP.headline }}>
              <Rich text={cv.headline.text} />
            </Text>
          )}
          {cv.contact.length > 0 && (
            <Text style={{ ...size(SIZE.contact), marginTop: GAP.contact }}>
              <Rich text={cv.contact.join(" | ")} />
            </Text>
          )}
        </View>

        {cv.sections.map(({ title, education, lines, entries }, index) => (
          <View key={index}>
            <View style={{ marginTop: GAP.section }} minPresenceAhead={45}>
              <Text style={{ ...size(SIZE.title), ...BOLD }}>{title}</Text>
              <View
                style={{
                  marginTop: GAP.rule,
                  marginBottom: GAP.afterRule,
                  height: GAP.ruleHeight,
                  backgroundColor: "black",
                }}
              />
            </View>
            {lines.map(({ text }, i) => (
              <Text key={i} style={{ ...JUSTIFY, marginTop: i ? GAP.line : 0 }}>
                <Rich text={text} />
              </Text>
            ))}
            {entries.map((entry, i) => (
              <EntryView key={i} entry={entry} education={education} />
            ))}
          </View>
        ))}
      </Page>
    </Document>
  );
}

export const makePdf = (cv: CvDraft): Promise<Blob> => pdf(<CvDocument cv={cv} />).toBlob();
