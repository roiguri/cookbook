import { Config } from '@remotion/cli/config';
Config.setEntryPoint('kit/video/src/index.ts');
Config.setPublicDir('.render-public');
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
// The phone captures are large; keep the decoder's memory bounded (11 GB machine).
Config.setConcurrency(3);
Config.setOffthreadVideoCacheSizeInBytes(1_200_000_000);
Config.setCrf(18);
