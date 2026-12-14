import L from 'leaflet';
import { expect } from 'chai';
import sinon from 'sinon';

import { COPYRIGHT_URL } from './constants';
import { _getHereTileBoxes, getHereAttributionMessage } from './utils';

const notice = (label, minLevel, maxLevel, boxes) => ({
  label,
  copyrightText: `Copyright of ${label}`,
  minLevel,
  maxLevel,
  boundingBoxes: boxes.map(([south, west, north, east]) => ({
    south,
    west,
    north,
    east,
  })),
});

const toLatLngBounds = ([south, west, north, east]) =>
  L.latLngBounds(L.latLng(south, west), L.latLng(north, east));

const SECRET = notice('Secret Organisation', 5, 20, [
  [34.8037, 20.3974, 41.0512, 26.5331],
  [38.9687, 19.3748, 40.3571, 20.3974],
  [-32.5901, 158.0863, -30.5901, 160.0863],
]);
const AUSTRALIA = notice('Australia', 5, 20, [
  [-13.1672, 95.8626, -11.1672, 97.8626],
  [-11.5539, 104.6728, -9.5539, 106.6728],
  [-32.5901, 158.0863, -30.5901, 160.0863],
]);
const CATS = notice('Cats', 0, 5, [[-40, 95, -32, 97]]);
const DOGS = notice('Dogs', 5, 20, [[-40, 95, -32, 97]]);
// Not part of the lite.day style, so it must never show up.
const NIGHT_ONLY = notice('Night only', 0, 20, [[-90, -180, 90, 180]]);

const COPYRIGHT_RESPONSE = {
  resources: {
    base: { styles: { 'lite.day': ['secret', 'australia', 'animals'] } },
  },
  copyrights: {
    secret: [SECRET],
    australia: [AUSTRALIA],
    animals: [CATS, DOGS],
    night: [NIGHT_ONLY],
  },
};

const attribution = (labels) =>
  ` <a target="_blank" href="https://leafletjs.com/">Leaflet</a> | &copy; 1987-${new Date().getFullYear()} HERE${labels} | <a target="_blank" href="https://legal.here.com/en/terms/serviceterms/us">Terms of Use</a>`;

describe('utils', function () {
  let fetchStub;

  beforeEach(function () {
    fetchStub = sinon.stub(global, 'fetch').resolves({
      json: () => Promise.resolve(COPYRIGHT_RESPONSE),
    });
  });

  afterEach(function () {
    sinon.restore();
  });

  describe('_getHereTileBoxes', function () {
    it('parse the tile boxes of the lite.day style', async function () {
      const result = await _getHereTileBoxes();

      expect(fetchStub).to.have.been.calledOnceWithExactly(COPYRIGHT_URL);
      expect(result).to.deep.equal(
        [SECRET, AUSTRALIA, CATS, DOGS].map(
          ({ label, copyrightText, minLevel, maxLevel, boundingBoxes }) => ({
            label,
            alt: copyrightText,
            minLevel,
            maxLevel,
            boxes: boundingBoxes.map(({ south, west, north, east }) =>
              toLatLngBounds([south, west, north, east])
            ),
          })
        )
      );
    });
  });

  describe('getHereAttributionMessage', function () {
    it('return the default attribution if not in an overlapping area', async function () {
      const result = await getHereAttributionMessage(
        toLatLngBounds([20, 20, 21, 21]),
        10
      );
      expect(result).to.equal(attribution(''));
    });

    it('return an extra attribution if in bounds', async function () {
      const result = await getHereAttributionMessage(
        toLatLngBounds([34.9, 21, 30, 25]),
        10
      );
      expect(result).to.equal(attribution(', Secret Organisation'));
    });

    it('return multiple attributions if within bounds of multiple boxes', async function () {
      const result = await getHereAttributionMessage(
        toLatLngBounds([-32.4, 159, -31.5, 159]),
        10
      );
      expect(result).to.equal(attribution(', Secret Organisation, Australia'));
    });

    it('vary the attribution message with the zoom level', async function () {
      const bounds = toLatLngBounds([-39, 95.1, -33, 96]);
      expect(await getHereAttributionMessage(bounds, 3)).to.equal(
        attribution(', Cats')
      );
      expect(await getHereAttributionMessage(bounds, 10)).to.equal(
        attribution(', Dogs')
      );
    });
  });
});
