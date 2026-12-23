export type NoteName = string;

export interface VideoAnnotation {
  id: string;
  start: number;
  end?: number;
  label: string;
  body: string;
}

export interface TrackVideo {
  provider: 'youtube';
  videoId: string;
  annotations: VideoAnnotation[];
}

export interface ItemMetadata {
  collection: string;
  performers: string;
  recording: string;
  language: string;
  rightsHolder: string;
  license: string;
  citationNote: string;
}

export interface McuDefinition {
  id: string;
  number: number;
  name: string;
  description?: string;
}

export interface TrackSummary {
  id: string;
  num: number;
  title: string;
  region: string;
  note?: string;
  mcuId?: string;
  mcu?: string;
  metadata?: ItemMetadata;
  albumStart: number;
  albumEnd: number;
  duration: number;
  audio: string;
  sourceUrl?: string;
  video?: TrackVideo;
  data: string;
  summary: {
    bpm: number;
    beatConfidence: number;
    centerName: string;
    tonalConfidence: number;
    pitchMeanVoices: number;
    pitchMultiFraction: number;
    hnrMedian: number | null;
  };
}

export interface AlbumMeta {
  title: string;
  subtitle: string;
  year: number;
  label: string;
  sourceUrl: string;
  methodNotes: string;
}

export interface IndexData {
  album: AlbumMeta;
  tracks: TrackSummary[];
  mcus?: McuDefinition[];
}

export interface AlbumEntry {
  index: number;
  label: string;
  timestamp: string;
  start: number;
  duration: number;
  selectedId: string | null;
}

export interface AlbumData {
  trackCount: number;
  tracks: AlbumEntry[];
}

export interface BeatData {
  bpm: number;
  confidence: number;
  stable: boolean;
  estimators: { name: string; bpm: number }[];
  estimatorAgreement: number;
  beatTimes: number[];
  onsetTimes: number[];
  envelopeTimes: number[];
  envelope: number[];
  tempoCandidates: { bpm: number; strength: number }[];
}

export interface PitchData {
  method: string;
  sampleRate: number;
  frameSize: number;
  hopSize: number;
  minHz: number;
  maxHz: number;
  binsPerOctave: number;
  nPitchBins: number;
  salienceTimes: number[];
  salience: number[][];
  times: number[];
  frames: number[][];
  meanVoices: number;
  maxVoices: number;
  coverage: number;
  multiVoiceFraction: number;
  spectralPeaksPerFrame: number;
  spectralPeaksP90: number;
}

export interface TonalData {
  centerName: string;
  centerPc: number;
  confidence: number;
  concentration: number;
  tuningCents: number;
  pitchClassProfile: number[];
  candidates: { name: string; score: number; pc: number }[];
  quarterCenters: ({ name: string; pc: number; score: number } | null)[];
  stability: number;
  alternativeCenterName: string;
  profileAgreement: number;
  profileCorrelation: number;
  chromaTimes: number[];
  chromaFrames: number[][];
}

export interface SsmData {
  n: number;
  times: number[];
  matrix: number[][];
  novelty: number[];
}


export interface QualityData {
  times: number[];
  hnr: (number | null)[];
  centroid: (number | null)[];
  flatness: (number | null)[];
  hnrCoverage: number;
  hnrMedian: number | null;
  centroidMedian: number;
  flatnessMedian: number;
}

export interface TrackData {
  id: string;
  num: number;
  title: string;
  region: string;
  note?: string;
  mcuId?: string;
  mcu?: string;
  metadata?: ItemMetadata;
  albumStart: number;
  albumEnd: number;
  duration: number;
  audio: string;
  sourceUrl?: string;
  video?: TrackVideo;
  waveform: number[];
  beat: BeatData;
  pitch: PitchData;
  tonal: TonalData;
  ssm: SsmData;
  quality: QualityData;
}
