// What the Grand Ending shows on its plaque and on the tooth's face at each moment (pure), from the
// timeline both editions share (config/cityFinale.ts).

import { endingCredit, endingFace, endingHug } from '../../config/cityFinale';

export interface EndingHudPose {
  faceAlpha: number;
  wink: boolean;
  happyEyes: boolean;
  hugArms: number;
  hugOpen: number;
  hugFold: number;
  hugSqueeze: number;
  creditCityIndex: number;
  creditAlpha: number;
}

export function endingHudPose(t: number, reducedMotion: boolean, allGold: boolean): EndingHudPose {
  const credit = endingCredit(t);
  const face = endingFace(t, allGold);
  const hug = endingHug(t, reducedMotion);
  return {
    faceAlpha: face.alpha,
    wink: face.wink,
    happyEyes: hug.happyEyes,
    hugArms: hug.arms,
    hugOpen: hug.open,
    hugFold: hug.fold,
    hugSqueeze: hug.squeeze,
    creditCityIndex: credit.index,
    creditAlpha: credit.alpha,
  };
}
