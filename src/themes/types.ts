/**
 * 主题系统类型定义
 * 浅色模式与自定义强调色
 */

/** 基础模式主题配置 */
export interface ModeTheme {
  name: string;
  bg: {
    primary: string;
    secondary: string;
    tertiary: string;
    hover: string;
    active: string;
  };
  text: {
    primary: string;
    secondary: string;
    tertiary: string;
    muted: string;
  };
  border: {
    default: string;
    strong: string;
  };
  shadow: {
    sm: string;
    md: string;
    lg: string;
  };
}

/** 强调色主题配置 */
export interface AccentTheme {
  name: string;
  label: {
    'zh-CN': string;
    'zh-TW'?: string;
    'en-US': string;
    'ja-JP'?: string;
    'ko-KR'?: string;
  };
  default: string;
  hover: string;
  light: string; // 浅色模式下的背景色
  lightDark: string; // 深色模式下的背景色
}

/** 支持的主题模式 */
export type ThemeMode = 'light';

/** 预设强调色名称（内置） */
export type PresetAccentColor =
  | 'emerald' // 宝石绿
  | 'lava' // 熔岩橙
  | 'titanium' // 钛金属
  | 'celadon' // 影青色
  | 'rosegold' // 流金粉
  | 'danxia' // 丹霞紫
  | 'deepsea' // 深海蓝
  | 'cambrian' // 寒武岩灰
  | 'pearl'; // 珍珠白

/** 支持的强调色名称
 *
 * - 预设强调色使用字面量联合类型（便于补全和类型检查）
 * - 通过交叉类型 (string & {}) 支持运行时注册的自定义强调色名称
 */
export type AccentColor = PresetAccentColor | (string & {}); // 允许运行时扩展的自定义名称

/** 自定义强调色配置（保存在配置文件中） */
export interface CustomAccent {
  id: string;
  /** 自定义强调色的名称，用于选择和应用 */
  name: AccentColor;
  /** 不同语言下的显示名称 */
  label: {
    'zh-CN': string;
    'zh-TW'?: string;
    'en-US': string;
    'ja-JP'?: string;
    'ko-KR'?: string;
  };
  /** 颜色配置 */
  colors: {
    default: string;
    hover: string;
    light: string;
    lightDark: string;
  };
}
