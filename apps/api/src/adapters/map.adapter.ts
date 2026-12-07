import { BadRequestException, Injectable } from '@nestjs/common';
import {
  MUMBAI_LOCALITIES,
  MumbaiLocality,
  findLocalityByNameOrSlug,
  isWithinMmrBounds,
} from '@nestmate/shared';

@Injectable()
export class MapAdapter {
  listConfiguredLocalities(): MumbaiLocality[] {
    return MUMBAI_LOCALITIES;
  }

  resolveLocality(nameOrSlug: string): MumbaiLocality {
    const loc = findLocalityByNameOrSlug(nameOrSlug);
    if (!loc) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_LOCALITY',
        message: `Locality "${nameOrSlug}" is not in the configured Mumbai/MMR coverage list`,
      });
    }
    return loc;
  }

  validateCoordinates(lat?: number, lng?: number): {
    latitude: number | null;
    longitude: number | null;
    isApprox: boolean;
  } {
    if (lat === undefined && lng === undefined) {
      return { latitude: null, longitude: null, isApprox: false };
    }
    if (lat === undefined || lng === undefined) {
      throw new BadRequestException(
        'Both latitude and longitude must be provided together',
      );
    }
    if (!isWithinMmrBounds(lat, lng)) {
      throw new BadRequestException(
        'Coordinates must lie within the configured Mumbai / MMR bounding box',
      );
    }
    return { latitude: lat, longitude: lng, isApprox: false };
  }
}
