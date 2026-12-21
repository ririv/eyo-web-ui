/**
 * 本地存储 key 的唯一出处。
 *
 * localStorage 按 origin 共享，`theme`、`language` 这类通用名谁都可能写。
 * 统一加 `infinity.` 前缀把命名空间圈出来，避免同域下的插件脚本或调试工具
 * 覆盖掉用户设置 —— 那种覆盖不报错，只会让偏好莫名其妙变掉，很难查。
 *
 * 集中在一处是因为 key 曾经散落在各模块里，`language` 一度被 settings 和
 * startup 各写了一遍字面量。
 *
 * 注意：外观相关 key 还在 index.html 的启动内联脚本里硬编码了一份。那段必须在
 * 首帧前同步执行（否则暗色模式会闪白），没法 import 常量，改名时要一起动。
 */
/** 浏览器里的明暗偏好；Android 由原生宿主保存。 */
export const APPEARANCE_SCHEME_STORAGE_KEY = 'app.appearance.scheme';
/** 用户启用的主题 ID 列表，从下往上叠加。 */
export const APPEARANCE_THEMES_STORAGE_KEY = 'app.appearance.themes';
/** 设置页主题列表的顺序，从上到下，包含未启用和暂未注册的主题。 */
export const APPEARANCE_THEME_ORDER_STORAGE_KEY = 'app.appearance.themeOrder';
/** 已经自动加入过主题列表的主题 ID；用户移除后不再自动加回。 */
export const APPEARANCE_AUTO_ENABLED_THEMES_STORAGE_KEY = 'app.appearance.autoEnabledThemes';
export const APPEARANCE_FIRST_PAINT_STORAGE_KEY = 'app.appearance.firstPaint';
export const ACCENT_PREFERENCES_STORAGE_KEY = 'infinity.accentPalette';
export const LANGUAGE_STORAGE_KEY = 'infinity.language';
export const CHAT_FONT_SIZE_STORAGE_KEY = 'infinity.chatFontSize';
export const CONVERSATION_READING_STORAGE_KEY = 'infinity.conversationReading.v1';
export const PAGE_SESSION_STORAGE_KEY = 'infinity.pageSession.v1';
export const WELCOME_STORAGE_KEY = 'infinity.welcome';
export const MODEL_REASONING_PREFERENCE_STORAGE_KEY = 'infinity.modelReasoningPreference';
export const MODEL_CONNECTION_PREFERENCES_STORAGE_KEY = 'infinity.modelConnectionPreferences';
export const SSH_CONNECTION_ORDER_STORAGE_KEY = 'infinity.sshConnectionOrder';
export const DISABLED_MODEL_CHOICES_STORAGE_KEY = 'infinity.disabledModelChoices';
export const MCP_REGISTRY_SOURCES_STORAGE_KEY = 'infinity.mcpRegistrySources';
