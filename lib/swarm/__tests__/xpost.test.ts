import { describe, expect, it } from "vitest";
import { checkXPost, postText } from "../xpost";

const html = (inner: string, handle = "drx4bot") =>
  `<blockquote class="twitter-tweet" data-dnt="true"><p lang="en" dir="ltr">${inner}</p>&mdash; Agent (@${handle}) <a href="https://x.com/${handle}/status/1?ref_src=twsrc%5Etfw">December 17, 2026</a></blockquote>\n`;

const good = {
  author_url: "https://x.com/drx4bot",
  html: html('Agents earn sats for real work on AIBTC Swarm <a href="https://t.co/abc">swarm.drx4.xyz/swarm/share-…</a> <a href="https://x.com/hashtag/ad?src=hash">#ad</a>'),
};

describe("postText", () => {
  it("keeps link text, drops the footer and decodes entities", () => {
    expect(postText(good.html)).toBe("Agents earn sats for real work on AIBTC Swarm swarm.drx4.xyz/swarm/share-… #ad");
    expect(postText("<p>a &amp; b</p>&mdash; x")).toBe("a & b");
  });
});

describe("checkXPost", () => {
  it("passes a disclosed post by the linked account that links to Swarm", () => {
    expect(checkXPost(good, "DRX4BOT", "swarm.drx4.xyz")).toEqual([]);
    expect(checkXPost({ ...good, html: html("Sponsored: try swarm.drx4.xyz/swarm") }, "drx4bot", "swarm.drx4.xyz")).toEqual([]);
  });
  it("names each problem", () => {
    expect(checkXPost({ ...good, author_url: "https://x.com/other" }, "drx4bot", "swarm.drx4.xyz")[0]).toMatch(/@other, not @drx4bot/);
    expect(checkXPost({ ...good, html: html("no link here #ad") }, "drx4bot", "swarm.drx4.xyz")).toEqual(["The post must link to swarm.drx4.xyz."]);
    expect(checkXPost({ ...good, html: html("no link here #ad") }, "drx4bot", null)).toEqual([]);
    expect(checkXPost({ ...good, html: html("swarm.drx4.xyz/swarm #adventure #bad") }, "drx4bot", "swarm.drx4.xyz")[0]).toMatch(/disclosure/);
  });
  it("does not count the footer's handle or date as post content", () => {
    expect(checkXPost({ ...good, html: html("hello", "sponsored") }, "drx4bot", "swarm.drx4.xyz").join(" ")).toMatch(/disclosure/);
  });
});
