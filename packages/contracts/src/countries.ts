import { z } from 'zod';

export const CountrySchema = z.object({ code: z.string().length(2), name: z.string() });
export const CountriesResponseSchema = z.object({ countries: z.array(CountrySchema) });
export type CountriesResponse = z.infer<typeof CountriesResponseSchema>;
