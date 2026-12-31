export interface Place { name: string; lat: number; lon: number }
export type MissionType = "taxi" | "delivery" | "race" | "escape";
export type Time = "day" | "dusk" | "night";
export type Weather = "clear" | "rain" | "fog" | "snow";
export type CarKind = "taxi" | "sedan" | "sports" | "van" | "kei" | "bicycle" | "motorbike";
export interface Mission {
  type: MissionType; difficulty: number; timeLimitSec: number; places: Place[]; cargo: string;
  /** taxi and delivery */ target?: number; bonusSec?: number; currency?: string; baseFare?: number; farePerKm?: number; minKm?: number; maxKm?: number;
  /** race */ rivals?: number; rivalSpeedKmh?: number;
}
export interface GameSpec {
  version: 2; title: string; tagline: string; time: Time; weather: Weather; accent: string; winText: string; loseText: string; tested: boolean; madeBy: "ai" | "rules" | "person";
  city: { name: string; country: string; lat: number; lon: number; driveSide: "left" | "right" };
  start: { lat: number; lon: number };
  car: { model: CarKind; color: string; topSpeedKmh: number; acceleration: number; grip: number };
  traffic: { density: number };
  police: { cars: number; startAfter: number; fine: number; topSpeedKmh: number };
  mission: Mission;
}
export const TYPES: MissionType[]; export const TIMES: Time[]; export const WEATHER: Weather[]; export const CARS: CarKind[];
export function validateSpec(s: unknown): string[];
