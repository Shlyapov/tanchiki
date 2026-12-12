import { z } from 'zod';

export const PointSchema = z.object({
    x: z.number().finite(),
    y: z.number().finite()
});

export const SpawnSchema = z.object({
    team: z.string().min(1),
    x: z.number().finite(),
    y: z.number().finite()
});

export const ParsedMapSchema = z.object({
    name: z.string().min(1),
    w: z.number().positive(),
    h: z.number().positive(),
    ground: z.string().min(1),
    boundary: z.array(PointSchema).default([]),
    props: z.array(z.any()).default([]),
    spawns: z.array(SpawnSchema).default([])
});

export function validateParsedMap(map) {
    const result = ParsedMapSchema.safeParse(map);
    if (!result.success) {
        console.warn('Карта не прошла проверку схемы:', result.error.flatten());
        return false;
    }
    return true;
}