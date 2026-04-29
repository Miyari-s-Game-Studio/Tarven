import OpenAI from "openai";
import {
    Character,
    CharacterAppearance,
    CharacterPortraitSet,
    ChatMessage,
    Item,
    Monster,
    StatusEffect,
    TavernWorkshop,
    WorldConfig
} from "../game/types";
import {ChatSellRequest, ChatTurnResult, ChatWorkshopAssignmentRequest} from "./chatTypes";
import {useGameStore} from "../store/gameStore";

export type SummaryTrigger = 'endOfDay' | 'explorationDeparture';
export type AiWorldContextInput = Pick<WorldConfig, 'era' | 'tavernDescription' | 'rentPrice' | 'roomCapacity'>;

// Optional OpenRouter client
const openRouterClient = process.env.OPENROUTER_API_KEY ? new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: process.env.OPENROUTER_API_KEY,
    dangerouslyAllowBrowser: true, // safe for preview env
}) : null;

const DEFAULT_OPENROUTER_STRUCTURED_MODEL = 'xiaomi/mimo-v2.5-pro';
const DEFAULT_OPENROUTER_VISION_MODEL = 'openai/gpt-4.1-mini';
const DEFAULT_OPENROUTER_CHAT_MODEL = 'xiaomi/mimo-v2.5-pro';
const DEFAULT_OPENROUTER_FALLBACK_CHAT_MODEL = 'xiaomi/mimo-v2.5-pro';
const DEFAULT_OPENROUTER_IMAGE_MODEL = 'black-forest-labs/flux.2-max';
const DEFAULT_DIALOGUE_SCALE_POLICY = '未配置额外尺度政策：请保持对话健康、克制，避免生成露骨或越界内容。';

function getDialogueScalePolicyFromEnv(): string {
    const rawPolicy = process.env.DIALOGUE_SCALE_POLICY;
    if (typeof rawPolicy !== 'string') {
        return DEFAULT_DIALOGUE_SCALE_POLICY;
    }

    const policy = rawPolicy.trim();
    return policy || DEFAULT_DIALOGUE_SCALE_POLICY;
}

// Helper to convert File to base64
export function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => {
            const result = reader.result as string; // data:image/png;base64,....
            resolve(result.split(',')[1]); // return only base64 data
        };
        reader.onerror = error => reject(error);
    });
}

const defaultCharacterAppearance: CharacterAppearance = {
    appearance: '中长发，深棕发色，五官柔和，棕色眼睛，体态匀称，神情安静。',
    outerwear: '便于行动的简洁外衣，搭配基础长袜与轻便短靴，饰品较少。',
    underwear: '基础款内衣。',
};

function normalizeCharacterAppearance(appearance?: Partial<CharacterAppearance> | any): CharacterAppearance {
    const appearanceText = appearance?.appearance?.trim?.() || '';
    const outerwearText = appearance?.outerwear?.trim?.() || '';
    const underwearText = appearance?.underwear?.trim?.() || '';
    return {
        appearance: appearanceText || defaultCharacterAppearance.appearance,
        outerwear: outerwearText || defaultCharacterAppearance.outerwear,
        underwear: underwearText || defaultCharacterAppearance.underwear,
    };
}

function buildWorldContextPrompt(worldContext?: Partial<AiWorldContextInput>): string {
    if (!worldContext) {
        return '';
    }

    const parts: string[] = [];
    if (typeof worldContext.era === 'string' && worldContext.era.trim()) {
        parts.push(`时代背景：${worldContext.era.trim()}`);
    }
    if (typeof worldContext.tavernDescription === 'string' && worldContext.tavernDescription.trim()) {
        parts.push(`酒馆设定：${worldContext.tavernDescription.trim()}`);
    }
    if (Number.isFinite(worldContext.rentPrice)) {
        parts.push(`当前房租：${Math.max(0, Math.round(Number(worldContext.rentPrice)))}G/天`);
    }
    if (parts.length === 0) {
        return '';
    }

    return `\n\n【世界观补充】\n${parts.join('\n')}\n请在生成内容时尽量与上述世界观保持一致。`;
}

function normalizeGeneratedImageFromMessage(message: any): string | null {
    const images = Array.isArray(message?.images) ? message.images : [];
    for (const image of images) {
        const imageUrl = image?.image_url?.url || image?.url;
        if (typeof imageUrl === 'string' && imageUrl.trim()) {
            return imageUrl.trim();
        }

        if (typeof image?.b64_json === 'string' && image.b64_json.trim()) {
            const mimeType = typeof image?.mime_type === 'string' && image.mime_type.trim()
                ? image.mime_type.trim()
                : 'image/png';
            return `data:${mimeType};base64,${image.b64_json}`;
        }
    }
    return null;
}

function normalizeGeneratedImageFromChatResponse(response: any): string | null {
    const fromMessage = normalizeGeneratedImageFromMessage(response?.choices?.[0]?.message);
    if (fromMessage) {
        return fromMessage;
    }

    // Backward-compatible fallback for providers returning image endpoint style payload.
    const legacyImage = response?.data?.[0];
    if (typeof legacyImage?.url === 'string' && legacyImage.url.trim()) {
        return legacyImage.url.trim();
    }
    if (typeof legacyImage?.b64_json === 'string' && legacyImage.b64_json.trim()) {
        return `data:image/png;base64,${legacyImage.b64_json}`;
    }

    return null;
}

function parseDataUrlImage(dataUrl: string): { mimeType: string; base64Image: string } | null {
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
        return null;
    }
    return {
        mimeType: match[1],
        base64Image: match[2],
    };
}

async function generateImageByPrompt(prompt: string, referenceImageDataUrl?: string): Promise<string | null> {
    if (!openRouterClient) {
        console.warn("OpenRouter image generation skipped: OPENROUTER_API_KEY not configured.");
        return null;
    }

    const parsedReference = referenceImageDataUrl ? parseDataUrlImage(referenceImageDataUrl) : null;

    try {
        const response = await openRouterClient.chat.completions.create({
            model: DEFAULT_OPENROUTER_IMAGE_MODEL,
            messages: [
                {
                    role: 'user',
                    content: buildOpenRouterUserContent(prompt, parsedReference || undefined) as any,
                }
            ],
            modalities: ['image']
        } as any);

        const result = normalizeGeneratedImageFromChatResponse(response);
        if (result) {
            return result;
        }

        console.warn('OpenRouter image generation returned no image payload.');
        return null;
    } catch (error) {
        console.error('Image generation error:', error);
        return null;
    }
}

function buildCharacterImagePrompts(
    name: string,
    description: string,
    appearance?: Partial<CharacterAppearance>
): { outerwearPrompt: string; underwearPrompt: string } {
    const normalizedAppearance = normalizeCharacterAppearance(appearance);
    return {
        outerwearPrompt: `A polished cel-shaded anime character portrait of ${name}. Character description: ${description}.Appearance: ${normalizedAppearance.appearance}. Outfit: ${normalizedAppearance.outerwear}.Outfit focus: outerwear-themed version matching this setting. Clean line art, hand-drawn look, white background, detailed, vibrant colors, expressive, game-ready illustration.`,
        underwearPrompt: `Use the provided reference image as the same character base for ${name}. Keep face, body proportions, hair, pose style, and rendering consistency. Underwear: ${normalizedAppearance.underwear}. Create a version only dressed underwear. White background, clean anime line art, hand-drawn look, detailed, vibrant colors, game-ready illustration.`,
    };
}

export async function generateCharacterPortraitSet(
    name: string,
    description: string,
    appearance?: Partial<CharacterAppearance>
): Promise<CharacterPortraitSet | null> {
    const {outerwearPrompt, underwearPrompt} = buildCharacterImagePrompts(name, description, appearance);
    console.log(`ImageGeneration Outerwear Prompt:${outerwearPrompt}`);
    const outerwearImage = await generateImageByPrompt(outerwearPrompt);
    if (!outerwearImage) {
        return null;
    }

    console.log(`ImageGeneration Underwear Prompt:${underwearPrompt}`);
    const underwearImage = await generateImageByPrompt(underwearPrompt, outerwearImage);

    return {
        outerwear: outerwearImage,
        underwear: underwearImage || outerwearImage,
    };
}

function getOpenRouterClient(): OpenAI {
    if (!openRouterClient) {
        throw new Error('OPENROUTER_API_KEY not configured.');
    }
    return openRouterClient;
}

function makeStrictJsonSchema(schema: any): any {
    if (!schema || typeof schema !== 'object') {
        return schema;
    }

    if (Array.isArray(schema)) {
        return schema.map(item => makeStrictJsonSchema(item));
    }

    const normalized: Record<string, any> = {...schema};

    if (normalized.properties && typeof normalized.properties === 'object') {
        normalized.properties = Object.fromEntries(
            Object.entries(normalized.properties).map(([key, value]) => [key, makeStrictJsonSchema(value)])
        );
    }

    if (normalized.items) {
        normalized.items = makeStrictJsonSchema(normalized.items);
    }

    if (normalized.type === 'object' && normalized.additionalProperties === undefined) {
        normalized.additionalProperties = false;
    }

    return normalized;
}

function buildOpenRouterUserContent(
    prompt: string,
    imageInput?: { base64Image: string; mimeType: string }
): string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> {
    if (!imageInput) {
        return prompt;
    }

    return [
        {type: 'text', text: prompt},
        {
            type: 'image_url',
            image_url: {
                url: `data:${imageInput.mimeType};base64,${imageInput.base64Image}`,
            }
        }
    ];
}

function extractMessageText(content: unknown): string {
    if (typeof content === 'string') {
        return content;
    }

    if (Array.isArray(content)) {
        return content
            .map((part: any) => {
                if (typeof part === 'string') {
                    return part;
                }
                if (part?.type === 'text' && typeof part.text === 'string') {
                    return part.text;
                }
                return '';
            })
            .join('');
    }

    return '';
}

function unwrapJsonFence(text: string): string {
    const trimmed = text.trim();
    const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    return match?.[1]?.trim() || trimmed;
}

function extractJsonText(text: string): string {
    const cleaned = unwrapJsonFence(text);
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');

    if (firstBrace >= 0 && lastBrace > firstBrace) {
        return cleaned.slice(firstBrace, lastBrace + 1);
    }

    return cleaned;
}

function parseStructuredJson<T>(content: unknown): T {
    const text = extractMessageText(content);
    if (!text.trim()) {
        throw new Error('OpenRouter returned empty content.');
    }

    try {
        return JSON.parse(text) as T;
    } catch {
        return JSON.parse(extractJsonText(text)) as T;
    }
}

async function createTextCompletion(
    messages: OpenAI.Chat.ChatCompletionMessageParam[],
    options?: { model?: string; temperature?: number; maxTokens?: number }
): Promise<string> {
    const response = await getOpenRouterClient().chat.completions.create({
        model: options?.model || DEFAULT_OPENROUTER_FALLBACK_CHAT_MODEL,
        messages,
        temperature: options?.temperature ?? 0.8,
        max_tokens: options?.maxTokens ?? 1200,
    });

    return extractMessageText(response.choices?.[0]?.message?.content).trim();
}

async function createStructuredCompletion<T>({
                                                 schemaName,
                                                 schema,
                                                 prompt,
                                                 systemPrompt,
                                                 imageInput,
                                                 model,
                                                 maxTokens,
                                                 temperature,
                                             }: {
    schemaName: string;
    schema: Record<string, any>;
    prompt: string;
    systemPrompt?: string;
    imageInput?: { base64Image: string; mimeType: string };
    model?: string;
    maxTokens?: number;
    temperature?: number;
}): Promise<T> {
    const client = getOpenRouterClient();
    const strictSchema = makeStrictJsonSchema(schema);
    const buildMessages = (userPrompt: string): OpenAI.Chat.ChatCompletionMessageParam[] => {
        const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];

        if (systemPrompt) {
            messages.push({role: 'system', content: systemPrompt});
        }

        messages.push({
            role: 'user',
            content: buildOpenRouterUserContent(userPrompt, imageInput) as any,
        });

        return messages;
    };

    const requestBody: any = {
        model: model || (imageInput ? DEFAULT_OPENROUTER_VISION_MODEL : DEFAULT_OPENROUTER_STRUCTURED_MODEL),
        messages: buildMessages(prompt),
        temperature: temperature ?? 0.2,
        max_tokens: maxTokens ?? 1400,
        response_format: {
            type: 'json_schema',
            json_schema: {
                name: schemaName,
                strict: true,
                schema: strictSchema,
            }
        }
    };

    try {
        const response = await client.chat.completions.create(requestBody);
        return parseStructuredJson<T>(response.choices?.[0]?.message?.content);
    } catch (error) {
        console.warn(`Structured completion failed for ${schemaName}, retrying with prompt-only JSON instructions.`, error);
        const retryPrompt = `${prompt}\n\n请严格只输出一个合法 JSON 对象，不要使用 Markdown 代码块，不要输出额外解释。JSON Schema：\n${JSON.stringify(strictSchema, null, 2)}`;
        const retryResponse = await client.chat.completions.create({
            model: model || (imageInput ? DEFAULT_OPENROUTER_VISION_MODEL : DEFAULT_OPENROUTER_STRUCTURED_MODEL),
            messages: buildMessages(retryPrompt),
            temperature: temperature ?? 0.2,
            max_tokens: maxTokens ?? 1400,
        });
        return parseStructuredJson<T>(retryResponse.choices?.[0]?.message?.content);
    }
}

const characterBaseSchema = {
    type: 'object',
    properties: {
        name: {type: 'string', description: '角色的名字（中文）'},
        description: {type: 'string', description: '角色的背景故事和性格描述（50字左右）'},
        maxHp: {type: 'integer', description: '最大HP'},
        attack: {type: 'integer', description: '攻击力'},
        defense: {type: 'integer', description: '防御力'},
        speed: {type: 'integer', description: '速度'},
    },
    required: ['name', 'description', 'maxHp', 'attack', 'defense', 'speed']
};

const monsterGenerationSchema = {
    type: 'object',
    properties: {
        name: {type: 'string', description: '怪物名称'},
        description: {type: 'string', description: '怪物描述'},
        maxHp: {type: 'integer'},
        attack: {type: 'integer'},
        defense: {type: 'integer'},
        speed: {type: 'integer'},
    },
    required: ['name', 'description', 'maxHp', 'attack', 'defense', 'speed']
};

const statusGenerationSchema = {
    type: 'object',
    properties: {
        name: {type: 'string', description: '状态名称'},
        description: {type: 'string', description: '效果描述'},
        type: {type: 'string', enum: ['buff', 'debuff'], description: 'buff 或 debuff'},
        advRemovalText: {type: 'string', description: '如果需要通过聊天解除，请给出一段情景对话或条件描述，否则为空'},
    },
    required: ['name', 'description', 'type']
};

const uniqueCharacterSeedSchema = {
    type: 'object',
    properties: {
        name: {type: 'string', description: '新的角色名称（中文）'},
        description: {type: 'string', description: '新的角色核心特征描述'},
    },
    required: ['name', 'description']
};

const itemGenerationSchema = {
    type: 'object',
    properties: {
        name: {type: 'string', description: '物品名称'},
        description: {type: 'string', description: '物品描述'},
        type: {type: 'string', enum: ['equipment', 'consumable'], description: 'equipment 或者 consumable'},
        rarity: {
            type: 'string',
            enum: ['common', 'rare', 'epic', 'legendary'],
            description: 'common, rare, epic, or legendary'
        },
        statModifiers: {
            type: 'object',
            properties: {
                maxHp: {type: 'integer'},
                attack: {type: 'integer'},
                defense: {type: 'integer'},
                speed: {type: 'integer'},
            }
        }
    },
    required: ['name', 'description', 'type', 'rarity']
};

const chatSummarySchema = {
    type: 'object',
    properties: {
        title: {type: 'string'},
        content: {type: 'string'}
    },
    required: ['title', 'content']
};

const workshopWorkLogSchema = {
    type: 'object',
    properties: {
        content: {type: 'string'}
    },
    required: ['content']
};

const workshopInspectionSchema = {
    type: 'object',
    properties: {
        content: {type: 'string'}
    },
    required: ['content']
};

type CharacterBaseGenerationResult = {
    name: string;
    description: string;
    maxHp: number;
    attack: number;
    defense: number;
    speed: number;
};

type CharacterStagedGenerationResult = CharacterBaseGenerationResult & {
    appearance: CharacterAppearance;
};

async function generateCharacterInStages(
    sourcePrompt: string,
    worldContextPrompt: string,
    options?: {
        schemaNamePrefix?: string;
        imageInput?: { base64Image: string; mimeType: string };
        forcedName?: string;
        fallbackName?: string;
        fallbackDescription?: string;
    }
): Promise<CharacterStagedGenerationResult> {
    const imageInput = options?.imageInput;
    const schemaNamePrefix = options?.schemaNamePrefix || 'character_staged';
    const identityConstraint = options?.forcedName ? `\n角色名称必须保持为：${options.forcedName}` : '';

    const baseResult = await createStructuredCompletion<CharacterBaseGenerationResult>({
        schemaName: `${schemaNamePrefix}_base`,
        schema: characterBaseSchema,
        prompt: `${sourcePrompt}

第一步：只生成基础属性
字段仅包含：name、description、maxHp、attack、defense、speed。${identityConstraint}

生成数值时，请遵循以下规则：
最大HP：100 - 300
攻击力：10 - 50
防御力：5 - 30
速度：10 - 50${worldContextPrompt}`,
        imageInput,
    });

    const resolvedName = options?.forcedName || baseResult.name || options?.fallbackName || '未知少女';
    const resolvedDescription = baseResult.description || options?.fallbackDescription || '神秘的来客';

    const appearanceDescription = await createTextCompletion([
        {role: 'system', content: '你是角色美术设定编辑。输出纯文本，不要 JSON，不要 Markdown。'},
        {
            role: 'user',
            content: buildOpenRouterUserContent(`${sourcePrompt}

第二步：请写一段完整的角色外观描述文本（appearance）,不需要描述服饰。
角色名称：${resolvedName}
角色描述：${resolvedDescription}

要求：
1) 只输出一段文本，不要分点，不要 JSON 字段名。
2) 内容足够支持后续立绘生成（包含发型/发色/面部气质/腿长/腿的粗细/胸部大小/屁股大小）。
3) 40-120 字。${worldContextPrompt}`, imageInput) as any,
        },
    ], {
        model: imageInput ? DEFAULT_OPENROUTER_VISION_MODEL : DEFAULT_OPENROUTER_FALLBACK_CHAT_MODEL,
        temperature: 0.8,
    });

    const outerwearDescription = await createTextCompletion([
        {role: 'system', content: '你是角色服装设定编辑。输出纯文本，不要 JSON，不要 Markdown。'},
        {
            role: 'user',
            content: buildOpenRouterUserContent(`${sourcePrompt}

第三步：请写一段完整的角色外衣描述文本（outerwear）。
角色名称：${resolvedName}
角色描述：${resolvedDescription}

要求：
1) 只输出一段文本，不要分点，不要 JSON 字段名。
2) 只描述上装、下装、袜子、鞋子、配饰，不要写内衣。
3) 30-100 字。${worldContextPrompt}`, imageInput) as any,
        },
    ], {
        model: imageInput ? DEFAULT_OPENROUTER_VISION_MODEL : DEFAULT_OPENROUTER_FALLBACK_CHAT_MODEL,
        temperature: 0.4,
    });

    const underwearDescription = await createTextCompletion([
        {role: 'system', content: '你是角色服装设定编辑。输出纯文本，不要 JSON，不要 Markdown。'},
        {
            role: 'user',
            content: buildOpenRouterUserContent(`${sourcePrompt}

第四步：请写一段完整的角色内衣描述文本（underwear）。
角色名称：${resolvedName}
角色描述：${resolvedDescription}

要求：
1) 只输出一段文本，不要分点，不要 JSON 字段名。
2) 只描述内衣上装、内裤，不要写外衣。
3) 20-80 字。${worldContextPrompt}`, imageInput) as any,
        },
    ], {
        model: imageInput ? DEFAULT_OPENROUTER_VISION_MODEL : DEFAULT_OPENROUTER_FALLBACK_CHAT_MODEL,
        temperature: 0.4,
    });

    return {
        name: resolvedName,
        description: resolvedDescription,
        maxHp: baseResult.maxHp,
        attack: baseResult.attack,
        defense: baseResult.defense,
        speed: baseResult.speed,
        appearance: normalizeCharacterAppearance({
            appearance: appearanceDescription,
            outerwear: outerwearDescription,
            underwear: underwearDescription,
        }),
    };
}

export async function generateCharacterFromImage(
    base64Image: string,
    mimeType: string,
    worldContext?: Partial<AiWorldContextInput>
): Promise<Partial<Character>> {
    const worldContextPrompt = buildWorldContextPrompt(worldContext);
    const sourcePrompt = `你是一个二次元游戏角色设计师。玩家上传了一张美少女角色的立绘。
请根据这张图片的外貌特征，生成该角色的详细设定。
要求类型丰富，性格各异，并在ADV交互中体现出来。`;

    const result = await generateCharacterInStages(sourcePrompt, worldContextPrompt, {
        schemaNamePrefix: 'character_from_image',
        imageInput: {
            base64Image,
            mimeType,
        }
    });

    const normalizedAppearance = normalizeCharacterAppearance(result.appearance);
    const outerwearDataUrl = `data:${mimeType};base64,${base64Image}`;
    const {underwearPrompt} = buildCharacterImagePrompts(
        result.name || '未知少女',
        result.description || '神秘的来客',
        normalizedAppearance,
    );

    console.log(`ImageGeneration Underwear Prompt (from uploaded character image):${underwearPrompt}`);
    const generatedUnderwearImage = await generateImageByPrompt(underwearPrompt, outerwearDataUrl);

    return {
        name: result.name,
        description: result.description,
        maxHp: result.maxHp,
        hp: result.maxHp,
        attack: result.attack,
        defense: result.defense,
        speed: result.speed,
        appearance: normalizedAppearance,
        portraitUrl: outerwearDataUrl,
        portraitSet: {
            outerwear: outerwearDataUrl,
            underwear: generatedUnderwearImage || outerwearDataUrl,
        },
        portraitMode: 'outerwear',
    };
}

export async function generateMonsterFromImage(
    base64Image: string,
    mimeType: string,
    worldContext?: Partial<AiWorldContextInput>
): Promise<Partial<Monster>> {
    const worldContextPrompt = buildWorldContextPrompt(worldContext);
    const prompt = `根据玩家上传的这张图片，生成一个怪物的详细设定。
请给出合理的名字、描述以及战斗数值。
生成数值时：最大HP 50-500，攻击力 5-80，防御 0-40，速度 5-60。${worldContextPrompt}`;

    const result = await createStructuredCompletion<any>({
        schemaName: 'monster_from_image',
        schema: monsterGenerationSchema,
        prompt,
        imageInput: {
            base64Image,
            mimeType,
        }
    });

    return {
        name: result.name,
        description: result.description,
        maxHp: result.maxHp,
        hp: result.maxHp,
        attack: result.attack,
        defense: result.defense,
        speed: result.speed,
    };
}

export async function generateStatusFromImage(
    base64Image: string,
    mimeType: string,
    worldContext?: Partial<AiWorldContextInput>
): Promise<Partial<StatusEffect>> {
    const worldContextPrompt = buildWorldContextPrompt(worldContext);
    const prompt = `根据玩家上传的状态图标，生成一个状态效果。可以是增益也可以是减益。如果是特殊减益，需要包含一段通过ADV文字游戏移除该状态的情境描述。${worldContextPrompt}`;

    const result = await createStructuredCompletion<any>({
        schemaName: 'status_from_image',
        schema: statusGenerationSchema,
        prompt,
        imageInput: {
            base64Image,
            mimeType,
        }
    });

    return {
        name: result.name,
        description: result.description,
        type: result.type as 'buff' | 'debuff',
        advRemovalText: result.advRemovalText,
    };
}

export async function generateImageForEntity(
    name: string,
    description: string,
    type: 'character' | 'monster' | 'status' | 'item',
    appearance?: Partial<CharacterAppearance>
): Promise<string | null> {
    if (type !== 'character') {
        const prompt = type === 'monster'
            ? `A hand-drawn style fantasy monster illustration of ${name}. Description: ${description}. White background, detailed, vibrant colors, RPG style.`
            : type === 'item'
                ? `A hand-drawn style RPG item icon of ${name}. Description: ${description}. White background, detailed, vibrant colors, clear object.`
                : `A hand-drawn style RPG status effect icon for ${name}. Description: ${description}. White background, detailed, vibrant colors, clear symbol.`;
        console.log(`ImageGeneration Prompt:${prompt}`);
        return generateImageByPrompt(prompt);
    }
    const portraitSet = await generateCharacterPortraitSet(name, description, appearance);
    return portraitSet?.underwear || portraitSet?.outerwear || null;
}

export async function generateUniqueCharacterSeed(
    existingCharacters: Array<Pick<Character, 'name' | 'description'>>,
    worldContext?: Partial<AiWorldContextInput>
): Promise<{ name: string; description: string }> {
    const existingSummary = existingCharacters.length > 0
        ? existingCharacters.map((char, index) => `${index + 1}. 名称：${char.name}\n   描述：${char.description}`).join('\n')
        : '当前图鉴中还没有角色。';
    const worldContextPrompt = buildWorldContextPrompt(worldContext);

    const prompt = `你是一个二次元游戏角色创意设计师，现在需要为角色图鉴补充 1 个全新角色种子。
现有角色如下：
${existingSummary}

请先认真参考以上角色的名称和描述，确保新角色不会与现有角色重复，也不要只是换个词复写已有设定。
输出 1 个全新女性角色的：
1. name：中文书写的东方名称或西方音译名称，2-8 字，明显不同于现有角色，确保使用真实现代的姓+名。
2. description：30-80 字，概括她的核心特征、气质、经历或外观，用于后续详细生成

只输出 JSON。${worldContextPrompt}`;

    const result = await createStructuredCompletion<any>({
        schemaName: 'unique_character_seed',
        schema: uniqueCharacterSeedSchema,
        prompt,
    });

    return {
        name: result.name || `新住客${existingCharacters.length + 1}`,
        description: result.description || '神秘的新住客，等待进一步设定。',
    };
}

export async function generateCharacterFromText(
    name: string,
    description: string,
    worldContext?: Partial<AiWorldContextInput>
): Promise<Partial<Character>> {
    const worldContextPrompt = buildWorldContextPrompt(worldContext);
    const sourcePrompt = `你是一个二次元游戏角色设计师。玩家提供了一个角色的基本信息：
名称：${name}
描述：${description}

请根据这些信息，生成该角色的详细设定。
必须保留玩家提供的名称，不要改名；描述可以扩写，但核心特征不要偏离玩家提供的内容。
要求类型丰富，性格各异，并在ADV交互中体现出来。`;

    const result = await generateCharacterInStages(sourcePrompt, worldContextPrompt, {
        schemaNamePrefix: 'character_from_text',
        forcedName: name,
        fallbackName: name,
        fallbackDescription: description,
    });
    return {
        name: result.name || name,
        description: result.description || description,
        maxHp: result.maxHp,
        hp: result.maxHp,
        attack: result.attack,
        defense: result.defense,
        speed: result.speed,
        appearance: normalizeCharacterAppearance(result.appearance),
    };
}

export async function generateMonsterFromText(
    name: string,
    description: string,
    worldContext?: Partial<AiWorldContextInput>
): Promise<Partial<Monster>> {
    const worldContextPrompt = buildWorldContextPrompt(worldContext);
    const prompt = `根据玩家提供的基本信息，生成一个怪物的详细设定。
名称：${name}
描述：${description}

请给出合理的名字、描述以及战斗数值。
生成数值时：最大HP 50-500，攻击力 5-80，防御 0-40，速度 5-60。${worldContextPrompt}`;

    const result = await createStructuredCompletion<any>({
        schemaName: 'monster_from_text',
        schema: monsterGenerationSchema,
        prompt,
    });

    return {
        name: result.name || name,
        description: result.description || description,
        maxHp: result.maxHp,
        hp: result.maxHp,
        attack: result.attack,
        defense: result.defense,
        speed: result.speed,
    };
}

export async function generateStatusFromText(
    name: string,
    description: string,
    worldContext?: Partial<AiWorldContextInput>
): Promise<Partial<StatusEffect>> {
    const worldContextPrompt = buildWorldContextPrompt(worldContext);
    const prompt = `根据玩家提供的状态信息，生成一个状态效果。可以是增益也可以是减益。
名称：${name}
描述：${description}

如果是特殊减益，需要包含一段通过ADV文字游戏移除该状态的情境描述。${worldContextPrompt}`;

    const result = await createStructuredCompletion<any>({
        schemaName: 'status_from_text',
        schema: statusGenerationSchema,
        prompt,
    });

    return {
        name: result.name || name,
        description: result.description || description,
        type: result.type as 'buff' | 'debuff',
        advRemovalText: result.advRemovalText,
    };
}

export async function generateItemFromText(
    name: string,
    description: string,
    worldContext?: Partial<AiWorldContextInput>
): Promise<Partial<Item>> {
    const worldContextPrompt = buildWorldContextPrompt(worldContext);
    const prompt = `根据玩家提供的物品信息，生成一个物品（装备或道具）。
名称：${name}
描述：${description}

生成属性和类型时：类型必须是 equipment 或 consumable。如果是 equipment，可以提供 maxHp, attack, defense, speed 等属性修饰。稀有度为 common, rare, epic, legendary 之一。${worldContextPrompt}`;

    const result = await createStructuredCompletion<any>({
        schemaName: 'item_from_text',
        schema: itemGenerationSchema,
        prompt,
    });

    return {
        name: result.name || name,
        description: result.description || description,
        type: result.type as 'equipment' | 'consumable',
        rarity: result.rarity as 'common' | 'rare' | 'epic' | 'legendary',
        statModifiers: result.statModifiers,
    };
}

function normalizeLookupText(value: unknown): string {
    return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function buildWorkshopSearchResult(query: string): string {
    const store = useGameStore.getState();
    const workshops = Object.values(store.workshops || {});
    if (workshops.length === 0) {
        return '酒馆当前还没有开放的工作间。';
    }

    const normalizedQuery = normalizeLookupText(query);
    const matches = workshops.filter((workshop) => {
        if (!normalizedQuery) return true;
        const haystack = [workshop.name, workshop.environmentDescription, workshop.workDescription].join(' ').toLowerCase();
        return haystack.includes(normalizedQuery);
    });

    if (matches.length === 0) {
        return normalizedQuery
            ? `没有找到与「${query.trim()}」相关的岗位。`
            : '目前没有可检索的岗位。';
    }

    return matches
        .map((workshop) => {
            const workers = workshop.assignedCharacterIds.length;
            const vacancies = Math.max(0, workshop.maxWorkers - workers);
            return `岗位：${workshop.name}；工作内容：${workshop.workDescription || '未填写'}；环境：${workshop.environmentDescription || '未填写'}；日薪：${workshop.dailyWage}G；在岗 ${workers}/${workshop.maxWorkers}；空缺 ${vacancies}。`;
        })
        .join('\n');
}

function toPositiveInteger(value: unknown, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(1, Math.round(parsed)) : fallback;
}

function resolveChatSellRequest(character: Character, rawArgs: any): { request?: ChatSellRequest; error?: string } {
    const store = useGameStore.getState();
    const liveCharacter = store.characters[character.id] || character;
    const inventoryEntries = Object.entries(liveCharacter.inventory || {})
        .map(([itemId, count]) => ({itemId, count, item: store.items[itemId]}))
        .filter((entry): entry is { itemId: string; count: number; item: Item } => Boolean(entry.item));

    if (inventoryEntries.length === 0) {
        return {error: '背包是空的，没有可以出售的物品。'};
    }

    const itemId = typeof rawArgs?.itemId === 'string' ? rawArgs.itemId.trim() : '';
    const itemName = typeof rawArgs?.itemName === 'string'
        ? rawArgs.itemName.trim()
        : typeof rawArgs?.query === 'string'
            ? rawArgs.query.trim()
            : '';
    const quantity = toPositiveInteger(rawArgs?.quantity, 1);
    const expectedPrice = toPositiveInteger(rawArgs?.expectedPrice ?? rawArgs?.price, 0);
    const reason = typeof rawArgs?.reason === 'string' ? rawArgs.reason.trim() : '';

    if (!itemId && !itemName) {
        return {error: '请明确提供要出售的物品名称或 itemId。'};
    }

    if (expectedPrice <= 0) {
        return {error: '期望售价必须是正整数。'};
    }

    let matchedEntry = itemId
        ? inventoryEntries.find(entry => entry.itemId === itemId)
        : undefined;

    if (!matchedEntry && itemName) {
        const normalizedItemName = normalizeLookupText(itemName);
        matchedEntry = inventoryEntries.find(entry => normalizeLookupText(entry.item.name) === normalizedItemName)
            || inventoryEntries.find(entry => normalizeLookupText(entry.item.name).includes(normalizedItemName) || normalizedItemName.includes(normalizeLookupText(entry.item.name)));
    }

    if (!matchedEntry) {
        return {error: itemName ? `背包里没有找到「${itemName}」。` : '未能匹配到对应物品。'};
    }

    if (matchedEntry.count < quantity) {
        return {error: `你当前只有 ${matchedEntry.count} 个「${matchedEntry.item.name}」，不足以卖出 ${quantity} 个。`};
    }

    if (store.gold < expectedPrice) {
        return {error: `老板当前只有 ${store.gold}G，无法支付你期望的 ${expectedPrice}G。`};
    }

    return {
        request: {
            characterId: liveCharacter.id,
            characterName: liveCharacter.name,
            itemId: matchedEntry.itemId,
            itemName: matchedEntry.item.name,
            itemDescription: matchedEntry.item.description,
            itemImageUrl: matchedEntry.item.imageUrl,
            quantity,
            expectedPrice,
            reason: reason || undefined,
        }
    };
}

function resolveWorkshopAssignmentRequest(character: Character, rawArgs: any): { request?: ChatWorkshopAssignmentRequest; error?: string } {
    const store = useGameStore.getState();
    const liveCharacter = store.characters[character.id] || character;
    const workshops = Object.values(store.workshops || {});

    if (!liveCharacter.isInTavern) {
        return {error: `${liveCharacter.name} 当前不在酒馆，无法申请酒馆岗位。`};
    }
    if (liveCharacter.activeTask && liveCharacter.activeTask.type !== 'tavernJob') {
        return {error: `${liveCharacter.name} 当前有其他任务，暂时不能申请工作。`};
    }
    if (workshops.length === 0) {
        return {error: '当前没有可申请的工作间。'};
    }

    const workshopId = typeof rawArgs?.workshopId === 'string' ? rawArgs.workshopId.trim() : '';
    const workshopName = typeof rawArgs?.workshopName === 'string' ? rawArgs.workshopName.trim() : '';
    const reason = typeof rawArgs?.reason === 'string' ? rawArgs.reason.trim() : '';

    let matched: TavernWorkshop | undefined = workshopId
        ? store.workshops[workshopId]
        : undefined;

    if (!matched && workshopName) {
        const normalizedName = normalizeLookupText(workshopName);
        matched = workshops.find(workshop => normalizeLookupText(workshop.name) === normalizedName)
            || workshops.find(workshop => normalizeLookupText(workshop.name).includes(normalizedName) || normalizedName.includes(normalizeLookupText(workshop.name)));
    }

    if (!matched) {
        matched = workshops
            .filter(workshop => workshop.assignedCharacterIds.length < workshop.maxWorkers)
            .sort((a, b) => b.dailyWage - a.dailyWage)[0];
    }

    if (!matched) {
        return {error: '未找到合适工作间。'};
    }

    if (matched.assignedCharacterIds.includes(liveCharacter.id)) {
        return {error: `${liveCharacter.name} 已在「${matched.name}」工作。`};
    }
    if (matched.assignedCharacterIds.length >= matched.maxWorkers) {
        return {error: `工作间「${matched.name}」已满员。`};
    }

    return {
        request: {
            characterId: liveCharacter.id,
            characterName: liveCharacter.name,
            workshopId: matched.id,
            workshopName: matched.name,
            dailyWage: matched.dailyWage,
            reason: reason || undefined,
        }
    };
}

export async function chatWithCharacter(
    character: Character,
    userMessage: string,
    history: ChatMessage[],
    context: string = "",
    onChunk?: (text: string) => void,
    abortSignal?: AbortSignal
): Promise<ChatTurnResult> {
    const throwIfAborted = () => {
        if (abortSignal?.aborted) {
            throw new Error('CHAT_ABORTED');
        }
    };

    const systemPrompt = `${getDialogueScalePolicyFromEnv()}
你现在扮演游戏中的角色：${character.name}。
角色设定：${character.description}。
穿着：${character.appearance?.outerwear || '未知服装'}，内衣：${character.appearance?.underwear || '未知内衣'}。
情境：${context}

请用符合角色设定和情境的语气回复玩家。回答应偏向ADV文字游戏的风格，可以包含（表情或动作描写）。
当你缺钱（尤其是金币不足以支付房租）或者你对某个岗位感兴趣时，你应主动向老板提出想在酒馆工作，并可以先调用 search_tavern_jobs 检索岗位。
如果你想把自己背包里的物品卖给老板，必须调用 request_item_sale 函数，明确提出要卖的物品、数量与期望总价；在老板明确同意前，不要擅自认定交易已经完成。玩家同意或拒绝后，你会在后续消息中看到结果，再继续对话。
如果你想申请进入某个工作间，必须调用 request_workshop_assignment 函数发起正式申请；在老板同意前，不要默认已经入岗。`;

    const availableTools: OpenAI.Chat.ChatCompletionTool[] = [
        {
            type: "function",
            function: {
                name: "check_inventory",
                description: "检索角色的背包，查看当前持有的物品。",
                parameters: {
                    type: "object",
                    properties: {
                        query: {type: "string", description: "可选的搜索关键词，用于过滤结果。"}
                    }
                }
            }
        },
        {
            type: "function",
            function: {
                name: "get_exploration_history",
                description: "检索最近的探索日志/日记，了解小队的探索经历。",
                parameters: {
                    type: "object",
                    properties: {
                        query: {type: "string", description: "可选的搜索关键词，用于过滤结果。"}
                    }
                }
            }
        },
        {
            type: "function",
            function: {
                name: "get_recent_battles",
                description: "检索最近的战斗日志/回放记录，了解小队的历史战斗情况。",
                parameters: {
                    type: "object",
                    properties: {
                        query: {type: "string", description: "可选的搜索关键词，用于过滤结果。"}
                    }
                }
            }
        },
        {
            type: "function",
            function: {
                name: "get_library",
                description: "检索世界范围的图鉴配置，查看怪物、角色、物品的信息。",
                parameters: {
                    type: "object",
                    properties: {
                        query: {type: "string", description: "可选的搜索关键词，用于过滤结果。"}
                    }
                }
            }
        },
        {
            type: "function",
            function: {
                name: "get_chat_archives",
                description: "检索过去的归档对话记忆。可以看到自己和其他角色的过去的聊天记录总结。",
                parameters: {
                    type: "object",
                    properties: {
                        query: {type: "string", description: "可选的搜索关键词，用于过滤结果。"}
                    }
                }
            }
        },

        {
            type: "function",
            function: {
                name: "search_tavern_jobs",
                description: "检索酒馆工作间与岗位信息，可按关键词过滤（岗位名、环境描述、工作内容）。",
                parameters: {
                    type: "object",
                    properties: {
                        query: {type: "string", description: "可选的搜索关键词。"}
                    }
                }
            }
        },
        {
            type: "function",
            function: {
                name: "request_item_sale",
                description: "向玩家正式提出出售背包物品的请求。调用后界面会弹出交易确认框，玩家可以同意或拒绝。expectedPrice 表示这次交易的总价。",
                parameters: {
                    type: "object",
                    properties: {
                        itemId: {type: "string", description: "可选，想出售的物品 ID。知道时优先填写。"},
                        itemName: {type: "string", description: "想出售的物品名称。"},
                        quantity: {type: "integer", description: "想出售的数量，默认 1。"},
                        expectedPrice: {type: "integer", description: "这次交易期望的总价，必须为正整数。"},
                        reason: {type: "string", description: "可选，对老板补充一句出售理由或推销说辞。"}
                    },
                    required: ["itemName", "expectedPrice"]
                }
            }
        },
        {
            type: "function",
            function: {
                name: "request_workshop_assignment",
                description: "当角色想正式申请某个工作间岗位时调用。调用后会弹出老板审批框，老板同意后才会入岗。",
                parameters: {
                    type: "object",
                    properties: {
                        workshopId: {type: "string", description: "可选，想申请的工作间 ID。"},
                        workshopName: {type: "string", description: "可选，想申请的工作间名称。"},
                        reason: {type: "string", description: "可选，向老板说明申请理由。"}
                    }
                }
            }
        }
    ];

    const handleToolCalls = (toolCalls: OpenAI.Chat.ChatCompletionMessageToolCall[]) => {
        const store = useGameStore.getState();
        const results: Array<{ role: 'tool'; tool_call_id: string; content: string }> = [];
        let pendingSellRequest: ChatSellRequest | undefined;
        let pendingWorkshopAssignmentRequest: ChatWorkshopAssignmentRequest | undefined;

        for (const call of toolCalls) {
            if (call.type !== "function") continue;
            let output = "未知工具";
            let args: any = {};
            try {
                if (call.function.arguments) {
                    args = JSON.parse(call.function.arguments);
                }
            } catch (e) {
                console.error("Failed to parse tool arguments", e);
            }
            const query = (args.query || "").toString().toLowerCase();
            let shouldPauseForDecision = false;

            if (call.function.name === "check_inventory") {
                const char = store.characters[character.id];
                if (char && char.inventory && Object.keys(char.inventory).length > 0) {
                    let items = Object.entries(char.inventory).map(([itemId, count]) => {
                        const item = store.items[itemId];
                        return `${item?.name || itemId}: ${count}个`;
                    });
                    if (query) items = items.filter(i => i.toLowerCase().includes(query));
                    output = items.length > 0 ? "背包内容：" + items.join("，") : "背包中没有找到匹配的物品。";
                } else {
                    output = "背包是空的。";
                }
            } else if (call.function.name === "get_exploration_history") {
                let h = store.explorationHistory || [];
                let exps = h.map(exp => `- ${new Date(exp.timestamp).toLocaleString()} 队伍：${exp.team.map(id => store.characters[id]?.name).join(',')}。结果：${exp.success ? '成功' : '失败'}。片段：${exp.log.join('; ')}`);
                if (query) exps = exps.filter(e => e.toLowerCase().includes(query));
                output = exps.length === 0 ? "暂无匹配的探索日记。" : "匹配的探索日记记录：\n" + exps.slice(-5).join('\n');
            } else if (call.function.name === "get_recent_battles") {
                let replays = Object.values(store.replays).sort((a, b) => b.timestamp - a.timestamp);
                let reps = replays.map(r => `- ${new Date(r.timestamp).toLocaleString()} 结果：${r.winner === 'player' ? '胜利' : '失败'}。我方：${r.playerTeam.map(c => c.name).join(',')}，敌方：${r.enemyTeam.map(c => c.name).join(',')}。战斗日志：${r.events.map((e: any) => e.text).join('; ')}`);
                if (query) reps = reps.filter(r => r.toLowerCase().includes(query));
                output = reps.length === 0 ? "暂无匹配的战斗记录。" : "匹配的战斗记录：\n" + reps.slice(-5).join('\n');
            } else if (call.function.name === "get_library") {
                let chars = Object.values(store.characters).map(c => c.name);
                let monsters = Object.values(store.monsters).map(c => c.name);
                let items = Object.values(store.items).map(c => c.name);

                if (query) {
                    chars = chars.filter(c => c.toLowerCase().includes(query));
                    monsters = monsters.filter(c => c.toLowerCase().includes(query));
                    items = items.filter(c => c.toLowerCase().includes(query));
                }
                output = `图鉴内容 - 匹配角色: ${chars.join(', ') || '无'}。匹配怪物: ${monsters.join(', ') || '无'}。匹配物品: ${items.join(', ') || '无'}。`;
            } else if (call.function.name === "get_chat_archives") {
                let archives = store.chatArchives?.[character.id] || [];
                let archs = archives.map(a => `- 【${a.title}】(${new Date(a.timestamp).toLocaleDateString()}): ${a.content}`);
                if (query) archs = archs.filter(a => a.toLowerCase().includes(query));

                if (archs.length === 0) {
                    output = "暂无与你的归档对话记忆。";
                } else {
                    output = "与你的归档对话总结：\n" + archs.slice(-10).join('\n\n');
                }
            } else if (call.function.name === "request_item_sale") {
                const resolved = resolveChatSellRequest(character, args);
                if (resolved.request && !pendingSellRequest) {
                    pendingSellRequest = resolved.request;
                    shouldPauseForDecision = true;
                    if (onChunk) onChunk(`\n（她拿出了想卖的东西，等待你的决定……）\n`);
                } else {
                    output = resolved.error || '暂时无法发起这笔交易请求。';
                }
            } else if (call.function.name === "search_tavern_jobs") {
                output = buildWorkshopSearchResult(args.query || '');
            } else if (call.function.name === "request_workshop_assignment") {
                const resolved = resolveWorkshopAssignmentRequest(character, args);
                if (resolved.request && !pendingWorkshopAssignmentRequest) {
                    pendingWorkshopAssignmentRequest = resolved.request;
                    shouldPauseForDecision = true;
                    if (onChunk) onChunk(`\n（她认真地递上了一份岗位申请，等待你的决定……）\n`);
                } else {
                    output = resolved.error || '暂时无法发起岗位申请。';
                }
            }

            if (!shouldPauseForDecision) {
                if (onChunk) onChunk(`\n（查阅资料：${call.function.name}...）\n`);
                results.push({
                    role: "tool" as const,
                    tool_call_id: call.id,
                    content: output
                });
            }
        }

        return {
            toolResults: results,
            pendingSellRequest,
            pendingWorkshopAssignmentRequest,
        };
    };

    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
        {role: 'system', content: systemPrompt},
        ...history.slice(-10).map(m => ({
            role: m.role as 'user' | 'assistant',
            content: m.content
        })),
        {role: 'user', content: userMessage}
    ];

    try {
        async function runChatLoop(): Promise<ChatTurnResult> {
            throwIfAborted();
            let currentMessages = [...messages];
            let fullText = "";

            // Allow maximum 3 tool roundtrips
            for (let i = 0; i < 3; i++) {
                throwIfAborted();
                const createObj: any = {
                    model: DEFAULT_OPENROUTER_CHAT_MODEL,
                    messages: currentMessages,
                    tools: availableTools,
                    max_tokens: 2500,
                    temperature: 0.8,
                    stream: true,
                    thinking: {"type": "enabled"},
                    reasoning_effort: "xhigh",
                };
                const stream = await getOpenRouterClient().chat.completions.create(createObj, {timeout: 15000}) as unknown as AsyncIterable<any>;

                let currentResponseText = "";
                const currentToolCalls: { [index: number]: OpenAI.Chat.ChatCompletionMessageToolCall } = {};

                for await (const chunk of stream) {
                    throwIfAborted();
                    const delta = chunk.choices[0]?.delta;
                    if (delta?.content) {
                        currentResponseText += delta.content;
                        if (onChunk) onChunk(delta.content);
                    }
                    if (delta?.tool_calls) {
                        for (const tc of delta.tool_calls) {
                            if (tc.index !== undefined) {
                                if (!currentToolCalls[tc.index]) {
                                    currentToolCalls[tc.index] = {
                                        id: tc.id || "",
                                        type: "function",
                                        function: {name: tc.function?.name || "", arguments: ""}
                                    };
                                }
                                if (tc.function?.arguments) {
                                    (currentToolCalls[tc.index] as any).function.arguments += tc.function.arguments;
                                }
                            }
                        }
                    }
                }

                fullText += currentResponseText;
                const toolCallsArray = Object.values(currentToolCalls);

                if (toolCallsArray.length > 0) {
                    throwIfAborted();
                    currentMessages.push({
                        role: "assistant",
                        content: currentResponseText || null,
                        tool_calls: toolCallsArray
                    });

                    const {toolResults, pendingSellRequest, pendingWorkshopAssignmentRequest} = handleToolCalls(toolCallsArray);
                    if (pendingSellRequest) {
                        return {
                            reply: fullText,
                            pendingSellRequest,
                        };
                    }
                    if (pendingWorkshopAssignmentRequest) {
                        return {
                            reply: fullText,
                            pendingWorkshopAssignmentRequest,
                        };
                    }

                    currentMessages.push(...toolResults);
                } else {
                    break; // Done, no tools requested
                }
            }
            return {reply: fullText};
        }

        return await runChatLoop();
    } catch (error) {
        if ((error as Error)?.message === 'CHAT_ABORTED') {
            return {reply: ''};
        }
        console.error("OpenRouter API error:", error);
        try {
            const fallbackReply = await createTextCompletion([
                {role: 'system', content: systemPrompt},
                ...history.slice(-10).map(m => ({
                    role: m.role as 'user' | 'assistant',
                    content: m.content,
                })),
                {role: 'user', content: userMessage}
            ], {
                model: DEFAULT_OPENROUTER_FALLBACK_CHAT_MODEL,
                temperature: 0.8,
                maxTokens: 1200,
            });

            if (fallbackReply && onChunk) {
                onChunk(fallbackReply);
            }

            return {reply: fallbackReply || "..."};
        } catch (e) {
            console.error("OpenRouter fallback error:", e);
            return {reply: "（似乎不想说话）"};
        }
    }
}

export async function generateWorkshopWorkLog(input: {
    characterName: string;
    workshopName: string;
    workshopEnvironment: string;
    workshopWorkDescription: string;
    day: number;
}): Promise<string> {
    const prompt = `你是酒馆经营游戏的叙事记录员。
请生成一段“日终工作记录”，用于记载角色今天在工作间里的真实工作情况。

第 ${input.day} 天
角色：${input.characterName}
工作间：${input.workshopName}
环境：${input.workshopEnvironment || '未设置'}
工作内容：${input.workshopWorkDescription || '未设置'}

要求：
1) 只写今天发生的事，不要编造跨天剧情。
2) 细节具体，体现动作、环境变化、成果或问题。
3) 用第三人称，40-120 字。
4) 输出 JSON：{ "content": "..." }`;

    try {
        const result = await createStructuredCompletion<{ content: string }>({
            schemaName: 'workshop_work_log',
            schema: workshopWorkLogSchema,
            prompt,
            maxTokens: 500,
            temperature: 0.6,
        });
        return (result.content || '').trim() || `${input.characterName} 在「${input.workshopName}」完成了今日工作，记录略。`;
    } catch (error) {
        console.error('Failed to generate workshop work log:', error);
        return `${input.characterName} 在「${input.workshopName}」忙碌到夜深，按流程完成了当天工作。`;
    }
}

export async function generateWorkshopInspection(input: {
    workshopName: string;
    workshopEnvironment: string;
    workshopWorkDescription: string;
    workers: string[];
    recentLogs: string[];
    day: number;
}): Promise<string> {
    const workersText = input.workers.length > 0 ? input.workers.join('、') : '暂无在岗成员';
    const logsText = input.recentLogs.length > 0
        ? input.recentLogs.map((log, index) => `${index + 1}. ${log}`).join('\n')
        : '暂无历史记录。';
    const prompt = `你是酒馆经营游戏的场景旁白。
请生成“玩家检视工作间”时看到的当前细致描述。

第 ${input.day} 天
工作间：${input.workshopName}
环境：${input.workshopEnvironment || '未设置'}
主要工作：${input.workshopWorkDescription || '未设置'}
在岗成员：${workersText}
最近记录：
${logsText}

要求：
1) 描述“现在眼前”的样子，不要跳到未来。
2) 描写空间、光线、器材、声音/气味、人员动作与氛围。
3) 用第二人称“你”或第三人称旁白均可，80-220 字。
4) 输出 JSON：{ "content": "..." }`;

    try {
        const result = await createStructuredCompletion<{ content: string }>({
            schemaName: 'workshop_inspection',
            schema: workshopInspectionSchema,
            prompt,
            maxTokens: 700,
            temperature: 0.7,
        });
        return (result.content || '').trim() || `你走近「${input.workshopName}」，这里一切井然有序。`;
    } catch (error) {
        console.error('Failed to generate workshop inspection:', error);
        return `你走进「${input.workshopName}」，空气里混着劳动后的余温，台面与工具都保留着忙碌过的痕迹。`;
    }
}

export async function summarizeChatHistory(
    characterName: string,
    chatHistory: ChatMessage[],
    trigger: SummaryTrigger
): Promise<{ title: string; content: string } | null> {
    try {
        const hasPlayerDialogue = chatHistory.some(message => message.role === 'user' && message.content.trim().length > 0);
        if (!hasPlayerDialogue) {
            return null;
        }

        const historyText = chatHistory.map(m => `${m.role === 'user' ? '玩家' : characterName}: ${m.content}`).join('\n');
        const triggerContext = trigger === 'endOfDay'
            ? `这发生在一天营业结束之后，角色准备带着当天的交流印象进入新的一天。`
            : `这发生在名为"${characterName}"的角色准备出发远征时。`;
        const prompt = `请对以下截断的一段角色对话记录进行总结和归档。
${triggerContext}
请输出JSON格式，包含"title"（一段简短有诗意或切合气氛的记忆标题，不超过15个字）和"content"（对这段对话发生的事情、提到的关键信息、角色情绪转变或决策的详细总结，以第三人称视角描述）。
只总结玩家与角色之间真正发生过交流的内容，不要为没有出现的信息编造细节。

对话记录：
${historyText}`;

        return await createStructuredCompletion<{ title: string; content: string }>({
            schemaName: 'chat_history_summary',
            schema: chatSummarySchema,
            prompt,
            maxTokens: 1000,
        });
    } catch (e) {
        console.error("Error summarizing chat history:", e);
        return null;
    }
}

