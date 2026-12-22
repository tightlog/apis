import { eaRiverSource } from '@tightlog/conditions/ea';
import {
  nearestGauges,
  parseRiverGaugeId,
  RIVER_GAUGE_SEARCH_KM,
} from '@tightlog/conditions/river';
import { unavailable } from '../../shared';
import type { Coordinates } from '../../validation/tool-inputs';
import type { RiverLevelResult } from '../../validation/tool-results';
import { environmentAgencyApi } from '../clients/environment-agency-api';
import { riverLevelResult } from './utils/river-level-result';

const eaRiver = eaRiverSource({
  get: (url, _freshness, schema) =>
    environmentAgencyApi.get(url, { schema, nullOn: [404] }),
});

const environmentAgencyService = {
  riverLevel: async (input: Coordinates): Promise<RiverLevelResult> => {
    const [nearest] = nearestGauges(await eaRiver.gaugesNear(input), input);
    const ref = nearest ? parseRiverGaugeId(nearest.id)?.ref : undefined;
    if (ref === undefined) {
      return unavailable(
        `no river gauge within ${RIVER_GAUGE_SEARCH_KM} km (Environment Agency covers England only)`,
      );
    }

    return riverLevelResult(await eaRiver.level(ref));
  },
};

export default environmentAgencyService;
