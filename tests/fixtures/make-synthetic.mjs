// Generates synthetic fixtures in the exact shape of the public syndication payload.
// Used where no stable public post was available (see docs/DECISIONS.md).
// Run: node tests/fixtures/make-synthetic.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "syndication");
const user = {
  id_str: "1000000000000000001",
  name: "PostFrame Fixtures",
  screen_name: "pf_fixtures",
  is_blue_verified: true,
  profile_image_shape: "Circle",
  verified: false,
  profile_image_url_https: "https://pbs.twimg.com/profile_images/1000000000000000001/fixture_normal.jpg",
};
const base = (id, text, extra = {}) => ({
  __typename: "Tweet",
  _fixture: "synthetic",
  lang: "en",
  favorite_count: 1234,
  conversation_count: 56,
  created_at: "2026-11-02T10:00:00.000Z",
  display_text_range: [0, Array.from(text).length],
  entities: {},
  id_str: id,
  text,
  user,
  edit_control: { edit_tweet_ids: [id], editable_until_msecs: "0", edits_remaining: "5", is_edit_eligible: true },
  news_action_type: "conversation",
  isEdited: false,
  isStaleEdit: false,
  ...extra,
});
const photo = (n) => ({
  display_url: "pic.x.com/fixture",
  expanded_url: `https://x.com/pf_fixtures/status/1900000000000000010/photo/${n}`,
  indices: [55, 78],
  media_url_https: `https://pbs.twimg.com/media/Fixture${n}.jpg`,
  original_info: { height: 1200, width: 1600, focus_rects: [] },
  type: "photo",
  url: "https://t.co/fixture4im",
  ext_alt_text: `Fixture photo ${n}`,
});

// 4 images
const fourText = "Four photos from the trip, in order. #travel @friend 🌄 https://t.co/fixture4im";
writeFileSync(
  join(dir, "1900000000000000010.json"),
  JSON.stringify(
    base("1900000000000000010", fourText, {
      display_text_range: [0, 54],
      entities: {
        hashtags: [{ indices: [37, 44], text: "travel" }],
        user_mentions: [{ id_str: "1", indices: [45, 52], name: "Friend", screen_name: "friend" }],
        media: [{ display_url: "pic.x.com/fixture", expanded_url: "https://x.com/x", indices: [55, 78], url: "https://t.co/fixture4im" }],
      },
      mediaDetails: [1, 2, 3, 4].map(photo),
    }),
    null,
    2,
  ),
);

// quote post (quotes the real text fixture 20)
const quoteText = "The very first one. Still undefeated &amp; still short. $TWTR";
writeFileSync(
  join(dir, "1900000000000000020.json"),
  JSON.stringify(
    base("1900000000000000020", quoteText, {
      display_text_range: [0, Array.from(quoteText).length],
      entities: { symbols: [{ indices: [56, 61], text: "TWTR" }] },
      quoted_tweet: {
        lang: "en",
        reply_count: 19263,
        retweet_count: 120000,
        favorite_count: 325673,
        created_at: "2006-03-21T20:50:14.000Z",
        display_text_range: [0, 24],
        entities: {},
        id_str: "20",
        text: "just setting up my twttr",
        user: { id_str: "12", name: "jack", screen_name: "jack", is_blue_verified: true, verified: false, profile_image_url_https: "https://pbs.twimg.com/profile_images/1661201415899951105/azNjKOSH_normal.jpg" },
        edit_control: { edit_tweet_ids: ["20"], editable_until_msecs: "0", edits_remaining: "5", is_edit_eligible: true },
        isEdited: false,
        isStaleEdit: false,
        self_thread: { id_str: "20" },
      },
    }),
    null,
    2,
  ),
);

// 5-post thread: 101 <- 102 <- 103 <- 104 <- 105
const threadTexts = [
  "A short thread on making good images of posts 🧵",
  "1. Keep the text readable: big font, generous padding.",
  "2. Pick a background that fits the mood, not the brand.",
  "3. Always link back to the original post.",
  "4. That's it. Thanks for reading! #design",
];
const ids = threadTexts.map((_, i) => `19000000000000001${String(i + 1).padStart(2, "0")}`);
threadTexts.forEach((t, i) => {
  const extra = {};
  if (t.includes("#design")) extra.entities = { hashtags: [{ indices: [34, 41], text: "design" }] };
  if (i > 0) {
    const prev = base(ids[i - 1], threadTexts[i - 1]);
    delete prev.__typename;
    delete prev._fixture;
    Object.assign(extra, {
      in_reply_to_screen_name: "pf_fixtures",
      in_reply_to_status_id_str: ids[i - 1],
      in_reply_to_user_id_str: user.id_str,
      parent: { ...prev, reply_count: 1, retweet_count: 2, favorite_count: 30 },
    });
  }
  writeFileSync(join(dir, `${ids[i]}.json`), JSON.stringify(base(ids[i], t, { created_at: `2026-11-02T10:0${i}:00.000Z`, ...extra }), null, 2));
});
console.log("ok");
