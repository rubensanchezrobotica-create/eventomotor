import assert from "node:assert/strict";
import test from "node:test";
import { V2_DISCIPLINE_FALLBACKS } from "./discipline-fallback-manifest";
import { assignV2TrackParticipationImages } from "./track-participation-images";

function fixtures(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `event-${index}`,
    title: `Evento ${index}`,
    imageUrl: "",
  }));
}

for (const [family, vehicle, count, ids] of [
  ["motorcycle", "moto", 115, ["circuito-02", "circuito-05", "circuito-06", "circuito-08"]],
  ["car", "coche", 10, ["circuito-01", "circuito-03", "circuito-16"]],
] as const) {
  test(`${family}: balances only reviewed assets across rows and pages`, () => {
    const events = fixtures(count);
    const assignments = assignV2TrackParticipationImages(events, family);
    assert.deepEqual(assignV2TrackParticipationImages(events, family), assignments);
    const images = [...assignments.values()];
    assert.equal(images.length, count);
    assert.deepEqual([...new Set(images.map(image => image.fallbackId))].sort(), ids);

    for (const [index, image] of images.entries()) {
      const asset = V2_DISCIPLINE_FALLBACKS.find(candidate => candidate.id === image.fallbackId);
      assert.equal(asset?.vehicle, vehicle);
      assert.equal(asset?.discipline, "circuito");
      assert.equal(image.kind, "representative");
      assert.equal(image.label, "Imagen representativa");
      assert.notEqual(image.src, images[index - 1]?.src);
      if (index % 3 === 2) assert.notEqual(image.src, images[index - 2]?.src);
    }
    const frequency = ids.map(id => images.filter(image => image.fallbackId === id).length);
    assert.ok(Math.max(...frequency) - Math.min(...frequency) <= 1);
  });
}

test("keeps every valid own image, including shared images, and fills invalid ones", () => {
  const events = fixtures(5);
  events[0].imageUrl = " https://example.com/trackday.webp ";
  events[1].imageUrl = "/images/official-trackday.webp";
  events[2].imageUrl = events[1].imageUrl;
  events[3].imageUrl = "//example.com/not-a-local-image.webp";
  events[4].imageUrl = "ftp://example.com/invalid.webp";
  const images = [...assignV2TrackParticipationImages(events, "car").values()];

  assert.deepEqual(images[0], {
    kind: "event",
    src: "https://example.com/trackday.webp",
    alt: "Imagen del evento Evento 0",
  });
  assert.equal(images[1].src, events[1].imageUrl);
  assert.equal(images[2].src, events[2].imageUrl);
  assert.deepEqual(images.slice(1).map(image => image.kind), ["event", "event", "representative", "representative"]);
});

test("representative choices leave room for an adjacent valid own image", () => {
  const events = fixtures(5);
  const ownSrc = V2_DISCIPLINE_FALLBACKS.find(asset => asset.id === "circuito-16")!.src;
  events[1].imageUrl = ownSrc;
  const images = [...assignV2TrackParticipationImages(events, "car").values()];

  assert.equal(images[1].src, ownSrc);
  assert.equal(images[1].kind, "event");
  assert.notEqual(images[0].src, ownSrc);
  assert.notEqual(images[2].src, ownSrc);
});

test("returns no assignments for an empty filter", () => {
  assert.equal(assignV2TrackParticipationImages([], "motorcycle").size, 0);
});

test("can reuse an earlier row's image to preserve all three images in the current row", () => {
  const events = fixtures(6);
  const [first, second, third] = ["circuito-16", "circuito-03", "circuito-01"].map(id =>
    V2_DISCIPLINE_FALLBACKS.find(asset => asset.id === id)!.src);
  events[1].imageUrl = second;
  events[2].imageUrl = "/images/official-trackday.webp";
  events[4].imageUrl = first;
  events[5].imageUrl = third;

  const images = [...assignV2TrackParticipationImages(events, "car").values()];
  assert.deepEqual(images.slice(3).map(image => image.src), [second, first, third]);
});
