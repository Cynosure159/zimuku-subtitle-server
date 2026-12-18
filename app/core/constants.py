"""项目共享的媒体与字幕文件扩展名常量（单一真相源）。"""

# 支持识别与归档的全部字幕格式
SUBTITLE_EXTENSIONS: frozenset[str] = frozenset({".srt", ".ass", ".ssa", ".vtt", ".sub", ".sup"})
SUBTITLE_EXTENSION_TUPLE: tuple[str, ...] = tuple(SUBTITLE_EXTENSIONS)

# 支持视频扫描与同目录字幕匹配的媒体格式
VIDEO_EXTENSIONS: frozenset[str] = frozenset(
    {".mp4", ".mkv", ".avi", ".ts", ".rmvb", ".mov", ".wmv", ".flv", ".m4v", ".webm"}
)
