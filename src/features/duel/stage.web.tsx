import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import type { StageProps } from './combat-canvas';

export default function Stage(props: StageProps) {
  return <WithSkiaWeb<StageProps> opts={{ locateFile: () => '/canvaskit.wasm' }}
    getComponent={() => import('./combat-canvas')} componentProps={props} />;
}
