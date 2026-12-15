import type { Post } from "../types";

export const bugWalkingSimulator: Post = {
  slug: "bug-walking-simulator",
  category: "other",
  title: "Bug Walk (Controls Experiment)",
  date: "2026-12-14",
  summary:
    "A walking simulator experiment. Six legs, six keys, and a feast of crumbs to collect.",
  actionLabel: "Play",
  blocks: [
    {
      type: "paragraph",
      text: [
        "There are many walking simulators out there in the world, and this one is my own little experiment with silly controls and clumsy movement.",
      ],
    },
    {
      type: "paragraph",
      text: [
        "You’re an ant on a picnic blanket. Every leg gets its own key: *Q*, *S* and *X* are your left legs from front to back, and *O*, *K* and *M* are your right. Hold a key to lift that leg and swing it forward, then let go to plant it and push. Lift too many legs at once and you’ll fall over. Gather all the crumbs and carry them home, and watch out for sticky jam.",
      ],
    },
    {
      type: "paragraph",
      text: ["I recommend keeping a finger on each key and imagining your fingers as bug legs. Give in to being a creepy crawly little critter and see how fast you can collect all the crumbs."]
    },
    {
      type: "minigame",
      id: "bug-walk",
    },
  ],
};
