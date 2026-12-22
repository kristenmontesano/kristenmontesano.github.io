import type { Post } from "../types";

export const coquinaClamSimulator: Post = {
  slug: "coquina-clam-simulator",
  category: "other",
  title: "Coquina Clam (Controls Experiment)",
  date: "2026-12-18",
  summary:
    "Wiggle your way through a tide cycle as a tiny beach clam. Dig, surf, eat plankton, and try not to become a sanderling snack.",
  actionLabel: "Play",
  blocks: [
    {
      type: "paragraph",
      text: [
        "I grew up in Florida, and one of my favorite things to do at the beach as a kid was hunting for coquina clams. I'd scoop up a handful of wet sand right where the waves come in, leave my scooped hands where the water could wash the sand away but my fingers were set just such that the clams wouldn’t be washed away too, and I'd have a bunch of tiny, rainbow-striped shells. After releasing, I'd watch them stick out a little foot and dig themselves right back into the sand in a couple of seconds. Impressively fast for such tiny little things. I’m also Puerto Rican, and coquinas are all over the beaches there too, so whenever we visited family it was a nice little beach crossover activity. Same game, both of my tropical homes!",
      ],
    },
    {
      type: "paragraph",
      text: [
        "So naturally, I made a game where *you* are the coquina. Like my bug walking simulator, this is a little experiment with alternative controls, and this time it’s a whole lot of wiggling.",
      ],
    },
    {
      type: "paragraph",
      text: [
        "These controls are as weird as you'd expect for controlling a clam. Drag down to push your foot into the sand, pause to let the tip swell up into an anchor, then drag up to pull yourself under. Wiggle side to side to rock your shell and loosen the sand. When a wave comes in, drag right with 2 fingers (or if using a mouse, click both buttons and drag right) to pop out and ride it. Hold still to stick your siphons up and slurp plankton. You’ve got one tide to eat as much as you can, so follow the waves up and back down the beach. Watch out for hungry sanderlings, and don’t dry out!",
      ],
    },
    {
      type: "paragraph",
      text: [
        "Tip: There's a hints bar in black just below the beach/playing area. Follow those hints if you don't know what to do."
      ],
    },
    {
      type: "paragraph",
      text: [
        "I did a little research for the realism of these controls. Biologists call it a ",
        {
          text: "dual-anchor cycle",
          href: "https://journals.biologists.com/jeb/article/218/2/176/14273/The-biomechanics-of-burrowing-and-boring",
        },
        ": the foot probes down, the shell snaps shut and ",
        {
          text: "squirts water to loosen the sand",
          href: "https://news.mit.edu/2014/robot-builds-on-insights-into-atlantic-razor-clam-dynamics",
        },
        ", the foot tip swells to anchor in, and then the clam yanks itself down with a little rock. Coquinas also ",
        {
          text: "surf on purpose",
          href: "https://www.biodiversitylibrary.org/part/19918",
        },
        "! They jump out of the sand as waves arrive so they can follow the tide up and down the beach. Which really explains a lot about all those beach days as a kid. (Fun bonus: one of the classic studies of how these clams dig was done on *Donax denticulatus*, the coquina from Puerto Rico’s beaches. Florida’s is its cousin, *Donax variabilis*.)",
      ],
    },
    {
      type: "minigame",
      id: "coquina",
    },
  ],
};
