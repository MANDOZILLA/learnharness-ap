// AP fork: ```svg fences in agent markdown render as an image; other fences stay code.
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup as renderMarkup } from "react-dom/server";
import { InteractionLayersProvider } from "../components/interaction-layers.tsx";
import { MessageResponse } from "../components/ai-elements/message.tsx";
import { isSvgFence } from "../components/md-blocks.tsx";

const renderToStaticMarkup = (node: React.ReactNode) => renderMarkup(<InteractionLayersProvider>{node}</InteractionLayersProvider>);
const render = (md: string) => renderToStaticMarkup(<MessageResponse mode="static">{md}</MessageResponse>);

const PARTICLES = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="white"/><circle cx="40" cy="50" r="12" fill="#3b82f6"/><text x="40" y="80" font-size="12">Na+</text><circle cx="90" cy="50" r="16" fill="#22c55e"/><text x="90" y="85" font-size="12">Cl-</text></svg>`;

describe("svg fences", () => {
	it("detects only complete svg-language fences", () => {
		assert.equal(isSvgFence("svg", PARTICLES), true);
		assert.equal(isSvgFence("SVG", `<?xml version="1.0"?>\n${PARTICLES}`), true);
		assert.equal(isSvgFence("xml", PARTICLES), false);
		assert.equal(isSvgFence("html", PARTICLES), false);
		assert.equal(isSvgFence("svg", "<svg><circle r='1'/>"), false, "unterminated stays code");
		assert.equal(isSvgFence("svg", "not an svg"), false);
	});

	it("renders a ```svg block as a data-URI image, not code", () => {
		const html = render("Particle view:\n\n```svg\n" + PARTICLES + "\n```\n");
		assert.match(html, /data-testid="md-svg"/);
		assert.match(html, /<img[^>]+src="data:image\/svg\+xml;charset=utf-8,/);
		assert.doesNotMatch(html, /data-testid="md-code"/);
		assert.equal(/<circle/.test(html), false, "svg markup is not inlined into the page DOM");
	});

	it("keeps java and xml fences as code blocks", () => {
		const html = render("```java\nint[] a = new int[3];\n```\n\n```xml\n" + PARTICLES + "\n```\n");
		assert.doesNotMatch(html, /data-testid="md-svg"/);
	});
});
