import type { CvDraft } from "../api/types";

// An invented improved CV, as the server sends it.
export const DRAFT: CvDraft = {
  name: "ALEX EXAMPLE",
  headline: { text: "" },
  contact: ["Da Nang", "[GitHub](https://github.com/alex)"],
  sections: [
    { title: "SKILLS", lines: [{ text: "**Frontend:** React" }], entries: [] },
    {
      title: "PROJECTS",
      lines: [],
      entries: [
        {
          name: "Shop",
          date: "2025",
          meta: { text: "*Developer* | React" },
          bullets: [
            { text: "Built a shop for [X] users.", changed: true, original: "Did a shop." },
            { text: "Made it [X%] faster." },
          ],
        },
      ],
    },
  ],
  missing: ["Won a prize in 2024"],
};
