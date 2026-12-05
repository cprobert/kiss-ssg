export function readModelFile(modelsDir: any, file: any): any;
/**
 * Each record of a folder model with the file it came from, relative to the
 * models folder (`blog/post-1.json`), in the order the folder model's array
 * has them: what a model schema names a failing record by. A file holding a
 * falsy value (`null`, `false`, `0`) is dropped with its name, as
 * `readModelsFromFolder` drops it, so the two stay aligned.
 *
 * @param {string} modelsDir
 * @param {string} folder
 * @returns {{ file: string, data: any }[]}
 */
export function readRecordsFromFolder(modelsDir: string, folder: string): {
    file: string;
    data: any;
}[];
export function readModelsFromFolder(modelsDir: any, folder: any): any[];
export function resolveModel(model: any, { modelsDir, logger, fetchImpl, fetchConfig }: {
    modelsDir: any;
    logger: any;
    fetchImpl?: typeof fetch;
    fetchConfig: any;
}): Promise<{
    id: string;
    data: any;
} | {
    data: {};
    id?: undefined;
}>;
