/**
 * Maps a Windows codepage number to the corresponding
 * Web-platform text encoding label.
 *
 * Source: https://github.com/hsivonen/encoding_rs/blob/4cdc020b767ef5ba3841eba258d2c0ed73fabdf4/generate-encoding-data.py#L188
 */
const cpToEncodingLabel = {
  932: "shift_jis",
  936: "gbk",
  949: "euc-kr",
  950: "big5",
  866: "ibm866",
  874: "windows-874",
  1200: "utf-16le",
  1201: "utf-16be",
  1250: "windows-1250",
  1251: "windows-1251",
  1252: "windows-1252",
  1253: "windows-1253",
  1254: "windows-1254",
  1255: "windows-1255",
  1256: "windows-1256",
  1257: "windows-1257",
  1258: "windows-1258",
  10000: "macintosh",
  10017: "x-mac-cyrillic",
  20866: "koi8-r",
  20932: "euc-jp",
  21866: "koi8-u",
  28592: "iso-8859-2",
  28593: "iso-8859-3",
  28594: "iso-8859-4",
  28595: "iso-8859-5",
  28596: "iso-8859-6",
  28597: "iso-8859-7",
  28598: "iso-8859-8",
  28600: "iso-8859-10",
  28603: "iso-8859-13",
  28604: "iso-8859-14",
  28605: "iso-8859-15",
  38598: "iso-8859-8-i",
  50221: "iso-2022-jp",
  54936: "gb18030",
  65001: "utf-8",
};

export default cpToEncodingLabel;
