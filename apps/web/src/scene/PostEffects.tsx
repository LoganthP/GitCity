import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import type { QualitySettings } from '@gitcity/renderer-3d';

/**
 * Cinematic finishing: contact occlusion, selective HDR bloom (only true light sources exceed the
 * threshold), filmic tone mapping and a restrained grade. Loaded only by presets that use it.
 */
export default function PostEffects({ quality }: { quality: QualitySettings }) {
  const full = quality.postprocessing === 'full';
  const ultra = quality.preset === 'ultra';
  return (
    <EffectComposer multisampling={ultra ? 4 : 0} enableNormalPass={false}>
      {full ? (
        <N8AO aoRadius={1.7} distanceFalloff={0.8} intensity={2.3} quality={ultra ? 'medium' : 'performance'} halfRes={!ultra} depthAwareUpsampling color="#0a0f18" />
      ) : (
        <></>
      )}
      <Bloom mipmapBlur luminanceThreshold={1.05} luminanceSmoothing={0.25} intensity={full ? 0.62 : 0.5} radius={0.72} levels={full ? 7 : 5} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <HueSaturation saturation={0.12} />
      <BrightnessContrast contrast={0.11} />
      <Vignette offset={0.28} darkness={0.42} />
      <SMAA />
    </EffectComposer>
  );
}
