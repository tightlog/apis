import { eaReadingsSchema, eaStationsSchema } from '@tightlog/conditions/ea';
import {
  eaReadingsUrl,
  eaStationsUrl,
  nearestLevelGauge,
  RIVER_GAUGE_SEARCH_KM,
} from '@tightlog/conditions/river';
import { unavailable } from '../../tools/unavailable';
import type { Coordinates } from '../../tools/schema';
import { getEa } from './utils/get-ea';
import { eaRiverLevelOf } from '../../tools/tool-results';

const environmentAgencyService = {
  riverLevel: async (input: Coordinates) => {
    const stations = await getEa(eaStationsUrl(input), eaStationsSchema);
    const nearest = nearestLevelGauge(stations, input);
    if (!nearest) {
      return unavailable(
        `no river gauge within ${RIVER_GAUGE_SEARCH_KM} km (Environment Agency covers England only)`,
      );
    }

    return eaRiverLevelOf(
      nearest.station,
      await getEa(eaReadingsUrl(nearest.measure['@id']), eaReadingsSchema),
    );
  },
};

export default environmentAgencyService;
