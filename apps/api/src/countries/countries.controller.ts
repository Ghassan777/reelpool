import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type CountriesResponse, CountriesResponseSchema } from '@reelpool/contracts';
import { Public } from '../auth/decorators.js';
import { openApiSchema } from '../common/openapi-schema.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('countries')
@Public()
@Controller('countries')
export class CountriesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Countries open for sign-up. Clients localise names from the ISO code.' })
  @ApiOkResponse({ schema: openApiSchema(CountriesResponseSchema) })
  async list(): Promise<CountriesResponse> {
    const countries = await this.prisma.country.findMany({
      where: { isActive: true },
      select: { code: true, name: true },
      orderBy: { name: 'asc' },
    });
    return { countries };
  }
}
