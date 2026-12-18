/** @jest-environment node */
import { jest } from '@jest/globals';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const client = require('../../../functions/utils/gemini/client.js');

let generateContentMock = jest.fn();
client.createClient = () => ({
  models: {
    generateContent: (...args) => generateContentMock(...args),
  },
});

const styledAvatar = require('../../../functions/utils/gemini/enhancement/styled-avatar.js');

beforeEach(() => {
  generateContentMock = jest.fn();
});

describe('functions/utils/gemini/enhancement/styled-avatar', () => {
  it('normalizes headwear, outfit, color, and heldItem with safe defaults and allowlist checks', () => {
    expect(styledAvatar.normalizeAvatarStyleOptions()).toEqual({
      headwear: 'none',
      outfit: 'apron',
      color: 'sage',
      heldItem: 'none',
    });

    expect(
      styledAvatar.normalizeAvatarStyleOptions({
        headwear: 'bandana',
        outfit: 'shirt',
        color: 'navy',
        heldItem: 'whisk',
      }),
    ).toEqual({
      headwear: 'bandana',
      outfit: 'shirt',
      color: 'navy',
      heldItem: 'whisk',
    });

    expect(
      styledAvatar.normalizeAvatarStyleOptions({
        headwear: 'crown',
        outfit: 'spacesuit',
        color: 'neon-pink',
        heldItem: 'chainsaw',
      }),
    ).toEqual({
      headwear: 'none',
      outfit: 'apron',
      color: 'sage',
      heldItem: 'none',
    });
  });

  it('builds Style C prompt with bandana, outfit, color, and held item clauses', () => {
    const bandanaPrompt = styledAvatar.buildStyledAvatarPrompt({
      headwear: 'bandana',
      outfit: 'chef-jacket',
      color: 'terracotta',
      heldItem: 'spoon',
    });
    expect(bandanaPrompt).toContain('Ultra-smooth matte 3D clay');
    expect(bandanaPrompt).toContain('warm terracotta kitchen bandana');
    expect(bandanaPrompt).toContain('double-breasted chef jacket');
    expect(bandanaPrompt).toContain('wooden cooking spoon');

    const minimal = styledAvatar.buildStyledAvatarPrompt({
      headwear: 'none',
      outfit: 'apron',
      color: 'sage',
      heldItem: 'none',
    });
    expect(minimal).toContain('with no hat or headwear');
    expect(minimal).toContain('soft sage-green linen kitchen apron');
    expect(minimal).toContain('no held props');
  });

  it('rejects missing, oversized, or unsupported MIME payloads', async () => {
    await expect(styledAvatar.generateStyledAvatar({ image: null })).rejects.toThrow(
      'image.base64 is required',
    );
    await expect(
      styledAvatar.generateStyledAvatar({
        image: { base64: 'a'.repeat(4 * 1024 * 1024 + 10), mimeType: 'image/jpeg' },
      }),
    ).rejects.toThrow('too large');
    await expect(
      styledAvatar.generateStyledAvatar({
        image: { base64: 'abc', mimeType: 'image/gif' },
      }),
    ).rejects.toThrow('Unsupported image MIME type');
  });

  it('calls IMAGE_ENHANCEMENT_MODEL with bundled style reference + user photo', async () => {
    generateContentMock.mockResolvedValue({
      candidates: [
        {
          content: {
            parts: [{ inlineData: { data: 'OUT_BASE64', mimeType: 'image/png' } }],
          },
        },
      ],
    });

    const res = await styledAvatar.generateStyledAvatar({
      image: { base64: 'USER_PHOTO_B64', mimeType: 'image/jpeg' },
      options: { headwear: 'chef-hat', outfit: 'apron', color: 'ochre', heldItem: 'coffee' },
    });

    expect(generateContentMock).toHaveBeenCalledTimes(1);
    const callArg = generateContentMock.mock.calls[0][0];
    expect(callArg.model).toBe(client.IMAGE_ENHANCEMENT_MODEL);
    expect(callArg.model).toBe('gemini-nano-banana-3');
    const parts = callArg.contents[0].parts;
    expect(parts).toHaveLength(3);
    expect(parts[0].text).toContain('white chef toque hat');
    expect(parts[0].text).toContain('warm mustard-ochre linen kitchen apron');
    expect(parts[0].text).toContain('coffee mug');
    expect(parts[1].inlineData.mimeType).toBe('image/jpeg');
    expect(parts[1].inlineData.data.length).toBeGreaterThan(1000);
    expect(parts[2].inlineData).toEqual({ data: 'USER_PHOTO_B64', mimeType: 'image/jpeg' });
    expect(res).toEqual({
      base64: 'OUT_BASE64',
      mimeType: 'image/png',
      options: { headwear: 'chef-hat', outfit: 'apron', color: 'ochre', heldItem: 'coffee' },
    });
  });
});
