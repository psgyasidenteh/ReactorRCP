/**
 * Official PIP PIC001 / ISA-5.1 / ISO 10628-2 / IEC 62424 P&ID Symbol Registry.
 * Compiled from 92 Deskely SVG symbols (https://deskely.com/resources/pid-symbols).
 * All symbols share canonical viewBox="0 0 96 64" for deterministic port alignment.
 *
 * Exports:
 *   - PID_SYMBOL_STANDARD
 *   - PID_SYMBOLS (frozen map of all 92 symbols)
 *   - listPidSymbolIds()
 *   - pidSvgStyleBlock(strokeWidth)
 *   - renderPidSymbol(id, opts)
 */

export const PID_SYMBOL_STANDARD = 'PIP PIC001 / ISA-5.1 / ISO 10628-2 / IEC 62424';

export const PID_SYMBOLS = Object.freeze({
  "agitator": Object.freeze({ title: "Agitator P&ID symbol", markup: "<circle cx=\"48\" cy=\"10\" r=\"8\"/><text x=\"48\" y=\"10\" font-size=\"9\" text-anchor=\"middle\" dominant-baseline=\"central\">M</text><path d=\"M48 18V50\"/><path d=\"M34 46L48 50L62 46M34 54L48 50L62 54\"/>" }),
  "air-cooler": Object.freeze({ title: "Air cooler P&ID symbol", markup: "<rect x=\"14\" y=\"10\" width=\"68\" height=\"22\"/><path d=\"M4 21H14M82 21H92\"/><path d=\"M14 21L22 14L30 28L38 14L46 28L54 14L62 28L70 14L78 28L82 21\"/><circle cx=\"48\" cy=\"48\" r=\"10\"/><path d=\"M38 48H58M48 38V58\"/>" }),
  "angle-valve": Object.freeze({ title: "Angle valve P&ID symbol", markup: "<path d=\"M4 26H22\"/><path d=\"M48 52V64\"/><path d=\"M22 12L48 26L22 40Z\"/><path d=\"M34 52L48 26L62 52Z\"/>" }),
  "ball-valve": Object.freeze({ title: "Ball valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><circle cx=\"48\" cy=\"32\" r=\"7\" class=\"w\"/>" }),
  "basket-strainer": Object.freeze({ title: "Basket strainer P&ID symbol", markup: "<path d=\"M4 32H30\"/><path d=\"M66 32H92\"/><path d=\"M30 24V56H66V24\"/><path d=\"M30 24H66\"/><path d=\"M36 30V50H60V30\" stroke-dasharray=\"3 3\"/>" }),
  "behind-panel-instrument": Object.freeze({ title: "Behind-panel instrument P&ID symbol", markup: "<circle cx=\"48\" cy=\"30\" r=\"17\" class=\"w\"/><path d=\"M31 30H65\" stroke-dasharray=\"4 3\"/><text x=\"48\" y=\"22.5\" font-size=\"9.5\" text-anchor=\"middle\" dominant-baseline=\"central\">PY</text><text x=\"48\" y=\"38.5\" font-size=\"8\" text-anchor=\"middle\" dominant-baseline=\"central\">101</text>" }),
  "blind-flange": Object.freeze({ title: "Blind flange P&ID symbol", markup: "<path d=\"M4 32H56\"/><path d=\"M56 18V46\" stroke-width=\"5\"/>" }),
  "butterfly-valve": Object.freeze({ title: "Butterfly valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><path d=\"M48 16V48\"/><circle cx=\"48\" cy=\"16\" r=\"2\" class=\"f\"/><circle cx=\"48\" cy=\"48\" r=\"2\" class=\"f\"/>" }),
  "cap": Object.freeze({ title: "Pipe cap P&ID symbol", markup: "<path d=\"M4 32H56\"/><path d=\"M56 22Q70 22 70 32Q70 42 56 42Z\"/>" }),
  "capillary-tube": Object.freeze({ title: "Capillary tube P&ID symbol", markup: "<path d=\"M6 32H90\"/><path d=\"M26 27L34 37M34 27L26 37M56 27L64 37M64 27L56 37\"/>" }),
  "centrifugal-pump": Object.freeze({ title: "Centrifugal pump P&ID symbol", markup: "<path d=\"M4 34H32\"/><circle cx=\"48\" cy=\"34\" r=\"16\"/><path d=\"M48 18H76\"/><path d=\"M38 48L34 58H62L58 48\"/>" }),
  "check-valve": Object.freeze({ title: "Check valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\" class=\"f\"/><path d=\"M38 12H58M52 8L58 12L52 16\"/>" }),
  "column": Object.freeze({ title: "Column P&ID symbol", markup: "<path d=\"M38 8Q38 2 48 2Q58 2 58 8V56Q58 62 48 62Q38 62 38 56Z\"/><path d=\"M38 16H54M42 24H58M38 32H54M42 40H58M38 48H54\"/>" }),
  "compressor": Object.freeze({ title: "Centrifugal compressor P&ID symbol", markup: "<path d=\"M4 32H30\"/><path d=\"M66 32H92\"/><circle cx=\"48\" cy=\"32\" r=\"18\"/><path d=\"M34 21L62 27M34 43L62 37\"/>" }),
  "computer-function": Object.freeze({ title: "Computer function P&ID symbol", markup: "<path d=\"M38 13H58L68 30L58 47H38L28 30Z\" class=\"w\"/><text x=\"48\" y=\"30\" font-size=\"10\" text-anchor=\"middle\" dominant-baseline=\"central\">FY</text>" }),
  "concentric-reducer": Object.freeze({ title: "Concentric reducer P&ID symbol", markup: "<path d=\"M4 32H34\"/><path d=\"M62 32H92\"/><path d=\"M34 18L62 26V38L34 46Z\"/>" }),
  "cone-roof-tank": Object.freeze({ title: "Cone roof tank P&ID symbol", markup: "<path d=\"M18 22L48 8L78 22V60H18Z\"/>" }),
  "control-valve": Object.freeze({ title: "Control valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><path d=\"M48 32V16\"/><path d=\"M32 16A16 11 0 0 1 64 16Z\" class=\"w\"/>" }),
  "cooling-tower": Object.freeze({ title: "Cooling tower P&ID symbol", markup: "<path d=\"M26 4Q38 30 22 60H74Q58 30 70 4Z\"/><path d=\"M28 50H68\" stroke-dasharray=\"4 3\"/>" }),
  "cyclone": Object.freeze({ title: "Cyclone P&ID symbol", markup: "<path d=\"M32 10H64V26L52 56H44L32 26Z\"/><path d=\"M48 2V18\"/><path d=\"M4 16H32\"/><path d=\"M48 56V64\"/>" }),
  "data-link": Object.freeze({ title: "Data link P&ID symbol", markup: "<path d=\"M6 32H90\"/><circle cx=\"30\" cy=\"32\" r=\"3.5\" class=\"w\"/><circle cx=\"48\" cy=\"32\" r=\"3.5\" class=\"w\"/><circle cx=\"66\" cy=\"32\" r=\"3.5\" class=\"w\"/>" }),
  "dcs-shared-display": Object.freeze({ title: "DCS shared display P&ID symbol", markup: "<rect x=\"31\" y=\"13\" width=\"34\" height=\"34\" class=\"w\"/><circle cx=\"48\" cy=\"30\" r=\"17\"/><path d=\"M31 30H65\"/><text x=\"48\" y=\"22.5\" font-size=\"9.5\" text-anchor=\"middle\" dominant-baseline=\"central\">FIC</text><text x=\"48\" y=\"38.5\" font-size=\"8\" text-anchor=\"middle\" dominant-baseline=\"central\">101</text>" }),
  "diaphragm-valve": Object.freeze({ title: "Diaphragm valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><path d=\"M28 20Q48 4 68 20\"/>" }),
  "drain": Object.freeze({ title: "Drain P&ID symbol", markup: "<path d=\"M4 32H92\"/><path d=\"M48 32V42\"/><path d=\"M42 42H54L48 48Z\"/><path d=\"M48 48V52\"/><path d=\"M38 52H58L52 62H44Z\"/>" }),
  "eccentric-reducer": Object.freeze({ title: "Eccentric reducer P&ID symbol", markup: "<path d=\"M4 25H34\"/><path d=\"M62 25H92\"/><path d=\"M34 18H62V32L34 46Z\"/><text x=\"48\" y=\"56\" font-size=\"9\" text-anchor=\"middle\" dominant-baseline=\"central\">FOT</text>" }),
  "electrical-signal": Object.freeze({ title: "Electrical signal line P&ID symbol", markup: "<path d=\"M6 32H90\" stroke-dasharray=\"8 5\"/>" }),
  "electromagnetic-signal": Object.freeze({ title: "Electromagnetic signal P&ID symbol", markup: "<path d=\"M6 32Q12 22 18 32T30 32T42 32T54 32T66 32T78 32T90 32\"/>" }),
  "expansion-joint": Object.freeze({ title: "Expansion joint P&ID symbol", markup: "<path d=\"M4 32H30\"/><path d=\"M66 32H92\"/><path d=\"M30 20V44M66 20V44\"/><path d=\"M30 20L36 14L42 20L48 14L54 20L60 14L66 20M30 44L36 50L42 44L48 50L54 44L60 50L66 44\"/>" }),
  "fan": Object.freeze({ title: "Fan or blower P&ID symbol", markup: "<path d=\"M4 32H30\"/><path d=\"M66 32H92\"/><circle cx=\"48\" cy=\"32\" r=\"18\"/><path d=\"M48 32Q40 20 48 16M48 32Q60 28 62 38M48 32Q44 46 36 42\"/>" }),
  "field-mounted-instrument": Object.freeze({ title: "Field-mounted instrument P&ID symbol", markup: "<circle cx=\"48\" cy=\"30\" r=\"17\" class=\"w\"/><text x=\"48\" y=\"25\" font-size=\"11\" text-anchor=\"middle\" dominant-baseline=\"central\">PI</text><text x=\"48\" y=\"37\" font-size=\"9\" text-anchor=\"middle\" dominant-baseline=\"central\">101</text>" }),
  "filter": Object.freeze({ title: "Filter P&ID symbol", markup: "<path d=\"M4 32H28\"/><path d=\"M68 32H92\"/><path d=\"M48 12L68 32L48 52L28 32Z\"/><path d=\"M48 12V52\" stroke-dasharray=\"4 3\"/>" }),
  "fired-heater": Object.freeze({ title: "Fired heater P&ID symbol", markup: "<path d=\"M22 18H74V58H22Z\"/><path d=\"M42 18V4H54V18\"/><path d=\"M4 28H30L34 34L38 28L42 34L46 28L50 34L54 28L58 34L62 28H92\"/><path d=\"M40 58Q36 50 42 46Q42 52 46 50Q46 44 52 42Q50 50 56 58\"/>" }),
  "flame-arrestor": Object.freeze({ title: "Flame arrestor P&ID symbol", markup: "<path d=\"M4 32H32\"/><path d=\"M64 32H92\"/><rect x=\"32\" y=\"20\" width=\"32\" height=\"24\"/><path d=\"M32 20L64 44M64 20L32 44\"/>" }),
  "flange": Object.freeze({ title: "Flange P&ID symbol", markup: "<path d=\"M4 32H92\"/><path d=\"M44 20V44M52 20V44\"/>" }),
  "flexible-hose": Object.freeze({ title: "Flexible hose P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 32Q30 18 38 32T54 32T70 32H74\"/>" }),
  "floating-roof-tank": Object.freeze({ title: "Floating roof tank P&ID symbol", markup: "<path d=\"M18 8V60H78V8\"/><path d=\"M18 20H78\"/><path d=\"M22 16H74\" stroke-dasharray=\"4 3\"/>" }),
  "flow-transmitter": Object.freeze({ title: "Flow transmitter P&ID symbol", markup: "<path d=\"M4 58H92\"/><path d=\"M45 50V64M51 50V64\"/><path d=\"M48 47V50\"/><circle cx=\"48\" cy=\"30\" r=\"17\" class=\"w\"/><text x=\"48\" y=\"25\" font-size=\"11\" text-anchor=\"middle\" dominant-baseline=\"central\">FT</text><text x=\"48\" y=\"37\" font-size=\"9\" text-anchor=\"middle\" dominant-baseline=\"central\">101</text><path d=\"M65 30H92\" stroke-dasharray=\"5 3\"/>" }),
  "four-way-valve": Object.freeze({ title: "Four-way valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M48 0V6\"/><path d=\"M48 58V64\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><path d=\"M34 6L48 32L62 6Z\"/><path d=\"M34 58L48 32L62 58Z\"/>" }),
  "gate-valve": Object.freeze({ title: "Gate valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/>" }),
  "gear-pump": Object.freeze({ title: "Gear pump P&ID symbol", markup: "<path d=\"M4 32H32\"/><path d=\"M64 32H92\"/><circle cx=\"48\" cy=\"32\" r=\"16\"/><circle cx=\"41\" cy=\"32\" r=\"6\"/><circle cx=\"55\" cy=\"32\" r=\"6\"/>" }),
  "globe-valve": Object.freeze({ title: "Globe valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><circle cx=\"48\" cy=\"32\" r=\"4.5\" class=\"f\"/>" }),
  "hand-operated-valve": Object.freeze({ title: "Hand operated valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><path d=\"M48 32V14\"/><path d=\"M36 14H60\"/>" }),
  "heat-traced-line": Object.freeze({ title: "Heat traced line P&ID symbol", markup: "<path d=\"M6 30H90\" stroke-width=\"3\"/><path d=\"M6 38H90\" stroke-dasharray=\"5 4\"/><text x=\"48\" y=\"50\" font-size=\"9\" text-anchor=\"middle\" dominant-baseline=\"central\">ET</text>" }),
  "horizontal-vessel": Object.freeze({ title: "Horizontal vessel P&ID symbol", markup: "<path d=\"M18 18H78Q90 18 90 32Q90 46 78 46H18Q6 46 6 32Q6 18 18 18Z\"/><path d=\"M58 46V56H70V46\"/>" }),
  "hydraulic-signal": Object.freeze({ title: "Hydraulic signal line P&ID symbol", markup: "<path d=\"M6 32H90\"/><path d=\"M28 24V32H34M58 24V32H64\"/>" }),
  "interlock": Object.freeze({ title: "Interlock P&ID symbol", markup: "<path d=\"M48 10L68 30L48 50L28 30Z\" class=\"w\"/><text x=\"48\" y=\"30\" font-size=\"12\" text-anchor=\"middle\" dominant-baseline=\"central\">I</text>" }),
  "jacketed-line": Object.freeze({ title: "Jacketed line P&ID symbol", markup: "<path d=\"M14 32H82\" stroke-width=\"3\"/><path d=\"M14 24H82V40H14Z\"/><path d=\"M4 32H14M82 32H92\"/>" }),
  "kettle-reboiler": Object.freeze({ title: "Kettle reboiler P&ID symbol", markup: "<path d=\"M10 38V30H30Q34 12 54 12H76Q88 12 88 30V38Q88 52 76 52H10Z\"/><path d=\"M10 34H62\"/><path d=\"M4 30H10M4 46H10\"/>" }),
  "level-gauge": Object.freeze({ title: "Level gauge P&ID symbol", markup: "<path d=\"M10 4V60\"/><path d=\"M10 12H40M10 52H40\"/><rect x=\"40\" y=\"8\" width=\"12\" height=\"48\"/><path d=\"M46 14V50\" stroke-dasharray=\"3 3\"/><text x=\"72\" y=\"32\" font-size=\"11\" text-anchor=\"middle\" dominant-baseline=\"central\">LG</text>" }),
  "level-transmitter": Object.freeze({ title: "Level transmitter P&ID symbol", markup: "<path d=\"M10 4V60\"/><path d=\"M10 12H48V13M10 52H48V47\"/><circle cx=\"48\" cy=\"30\" r=\"17\" class=\"w\"/><text x=\"48\" y=\"25\" font-size=\"11\" text-anchor=\"middle\" dominant-baseline=\"central\">LT</text><text x=\"48\" y=\"37\" font-size=\"9\" text-anchor=\"middle\" dominant-baseline=\"central\">101</text><path d=\"M65 30H92\" stroke-dasharray=\"5 3\"/>" }),
  "local-panel-instrument": Object.freeze({ title: "Local panel instrument P&ID symbol", markup: "<circle cx=\"48\" cy=\"30\" r=\"17\" class=\"w\"/><path d=\"M31 28H65M31 32H65\"/><text x=\"48\" y=\"22.5\" font-size=\"9.5\" text-anchor=\"middle\" dominant-baseline=\"central\">LIC</text><text x=\"48\" y=\"38.5\" font-size=\"8\" text-anchor=\"middle\" dominant-baseline=\"central\">101</text>" }),
  "magnetic-flow-meter": Object.freeze({ title: "Magnetic flow meter P&ID symbol", markup: "<path d=\"M4 32H32\"/><path d=\"M64 32H92\"/><circle cx=\"48\" cy=\"32\" r=\"16\"/><text x=\"48\" y=\"32\" font-size=\"12\" text-anchor=\"middle\" dominant-baseline=\"central\">M</text>" }),
  "mechanical-link": Object.freeze({ title: "Mechanical link P&ID symbol", markup: "<path d=\"M6 32H90\"/><circle cx=\"30\" cy=\"32\" r=\"3\" class=\"f\"/><circle cx=\"48\" cy=\"32\" r=\"3\" class=\"f\"/><circle cx=\"66\" cy=\"32\" r=\"3\" class=\"f\"/>" }),
  "minor-process-line": Object.freeze({ title: "Minor process line P&ID symbol", markup: "<path d=\"M6 32H90\" stroke-width=\"2\"/><path d=\"M60 26L70 32L60 38\"/>" }),
  "motor-operated-valve": Object.freeze({ title: "Motor operated valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><path d=\"M48 32V20\"/><circle cx=\"48\" cy=\"12\" r=\"9\" class=\"w\"/><text x=\"48\" y=\"12\" font-size=\"10\" text-anchor=\"middle\" dominant-baseline=\"central\">M</text>" }),
  "needle-valve": Object.freeze({ title: "Needle valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><path d=\"M48 32V10\"/><path d=\"M42 10H54L48 20Z\" class=\"f\"/>" }),
  "normally-closed-valve": Object.freeze({ title: "Normally closed valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\" class=\"f\"/><path d=\"M74 18L48 32L74 46Z\" class=\"f\"/><text x=\"48\" y=\"56\" font-size=\"10\" text-anchor=\"middle\" dominant-baseline=\"central\">NC</text>" }),
  "off-page-connector": Object.freeze({ title: "Off-page connector P&ID symbol", markup: "<path d=\"M4 32H34\"/><path d=\"M34 20H70L82 32L70 44H34Z\"/><text x=\"56\" y=\"32\" font-size=\"9\" text-anchor=\"middle\" dominant-baseline=\"central\">TO</text>" }),
  "open-tank": Object.freeze({ title: "Open tank P&ID symbol", markup: "<path d=\"M18 10V58H78V10\"/><path d=\"M22 22H74\" stroke-dasharray=\"4 3\"/>" }),
  "orifice-plate": Object.freeze({ title: "Orifice plate P&ID symbol", markup: "<path d=\"M4 32H92\"/><path d=\"M44 18V46M52 18V46\"/><text x=\"48\" y=\"56\" font-size=\"10\" text-anchor=\"middle\" dominant-baseline=\"central\">FE</text>" }),
  "panel-mounted-instrument": Object.freeze({ title: "Panel-mounted instrument P&ID symbol", markup: "<circle cx=\"48\" cy=\"30\" r=\"17\" class=\"w\"/><path d=\"M31 30H65\"/><text x=\"48\" y=\"22.5\" font-size=\"9.5\" text-anchor=\"middle\" dominant-baseline=\"central\">PIC</text><text x=\"48\" y=\"38.5\" font-size=\"8\" text-anchor=\"middle\" dominant-baseline=\"central\">101</text>" }),
  "piston-actuated-valve": Object.freeze({ title: "Piston actuated valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><path d=\"M48 32V20\"/><rect x=\"36\" y=\"2\" width=\"24\" height=\"18\" class=\"w\"/><path d=\"M36 11H60\"/>" }),
  "plate-heat-exchanger": Object.freeze({ title: "Plate heat exchanger P&ID symbol", markup: "<rect x=\"28\" y=\"10\" width=\"40\" height=\"44\"/><path d=\"M34 10V54M40 10V54M46 10V54M52 10V54M58 10V54M64 10V54\"/><path d=\"M4 18H28M68 18H92M4 46H28M68 46H92\"/>" }),
  "plc-function": Object.freeze({ title: "PLC function P&ID symbol", markup: "<rect x=\"31\" y=\"13\" width=\"34\" height=\"34\" class=\"w\"/><path d=\"M48 13L65 30L48 47L31 30Z\"/><text x=\"48\" y=\"30\" font-size=\"10\" text-anchor=\"middle\" dominant-baseline=\"central\">UY</text>" }),
  "plug-valve": Object.freeze({ title: "Plug valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><rect x=\"44\" y=\"25\" width=\"8\" height=\"14\" class=\"f\"/>" }),
  "pneumatic-signal": Object.freeze({ title: "Pneumatic signal line P&ID symbol", markup: "<path d=\"M6 32H90\"/><path d=\"M26 26L22 38M32 26L28 38M58 26L54 38M64 26L60 38\"/>" }),
  "positive-displacement-pump": Object.freeze({ title: "Positive displacement pump P&ID symbol", markup: "<path d=\"M4 32H32\"/><path d=\"M64 32H92\"/><circle cx=\"48\" cy=\"32\" r=\"16\"/><rect x=\"38\" y=\"26\" width=\"10\" height=\"12\" class=\"f\"/><path d=\"M48 32H60\"/>" }),
  "pressure-gauge": Object.freeze({ title: "Pressure gauge P&ID symbol", markup: "<path d=\"M4 58H92\"/><path d=\"M48 58V47\" stroke-dasharray=\"0\"/><circle cx=\"48\" cy=\"30\" r=\"17\" class=\"w\"/><text x=\"48\" y=\"25\" font-size=\"11\" text-anchor=\"middle\" dominant-baseline=\"central\">PI</text><text x=\"48\" y=\"37\" font-size=\"9\" text-anchor=\"middle\" dominant-baseline=\"central\">101</text>" }),
  "pressure-regulator": Object.freeze({ title: "Pressure regulator P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><path d=\"M48 32V16\"/><path d=\"M32 16A16 11 0 0 1 64 16Z\" class=\"w\"/><path d=\"M64 13H84V32\" stroke-dasharray=\"3 3\"/>" }),
  "pressure-safety-valve": Object.freeze({ title: "Pressure safety valve P&ID symbol", markup: "<path d=\"M48 64V54\"/><path d=\"M74 32H92\"/><path d=\"M34 54L48 32L62 54Z\"/><path d=\"M74 18L48 32L74 46Z\"/><path d=\"M48 32V22L40 19L56 13L40 7L48 4\"/>" }),
  "pressure-transmitter": Object.freeze({ title: "Pressure transmitter P&ID symbol", markup: "<path d=\"M4 58H92\"/><path d=\"M48 58V47\" stroke-dasharray=\"0\"/><circle cx=\"48\" cy=\"30\" r=\"17\" class=\"w\"/><text x=\"48\" y=\"25\" font-size=\"11\" text-anchor=\"middle\" dominant-baseline=\"central\">PT</text><text x=\"48\" y=\"37\" font-size=\"9\" text-anchor=\"middle\" dominant-baseline=\"central\">101</text><path d=\"M65 30H92\" stroke-dasharray=\"5 3\"/>" }),
  "process-line": Object.freeze({ title: "Process line P&ID symbol", markup: "<path d=\"M6 32H90\" stroke-width=\"4\"/><path d=\"M58 24L70 32L58 40\" stroke-width=\"3\"/>" }),
  "reciprocating-compressor": Object.freeze({ title: "Reciprocating compressor P&ID symbol", markup: "<path d=\"M4 32H28\"/><path d=\"M68 32H92\"/><rect x=\"28\" y=\"18\" width=\"40\" height=\"28\"/><rect x=\"38\" y=\"22\" width=\"8\" height=\"20\" class=\"f\"/><path d=\"M46 32H68\"/>" }),
  "rotameter": Object.freeze({ title: "Rotameter P&ID symbol", markup: "<path d=\"M48 64V54\"/><path d=\"M48 10V2\"/><path d=\"M42 54L36 10H60L54 54Z\"/><path d=\"M44 36H52L48 42Z\" class=\"f\"/>" }),
  "rupture-disc": Object.freeze({ title: "Rupture disc P&ID symbol", markup: "<path d=\"M4 32H40\"/><path d=\"M58 32H92\"/><path d=\"M40 18V46M58 18V46\"/><path d=\"M44 18Q56 32 44 46\"/>" }),
  "screw-pump": Object.freeze({ title: "Screw pump P&ID symbol", markup: "<path d=\"M4 32H32\"/><path d=\"M64 32H92\"/><circle cx=\"48\" cy=\"32\" r=\"16\"/><path d=\"M34 32L38 26L42 38L46 26L50 38L54 26L58 38L62 32\"/>" }),
  "shell-and-tube-heat-exchanger": Object.freeze({ title: "Shell and tube heat exchanger P&ID symbol", markup: "<path d=\"M16 20H80Q88 20 88 32Q88 44 80 44H16Z\"/><path d=\"M16 16V48\"/><path d=\"M4 26H16M4 38H16\"/><path d=\"M16 26H70Q76 26 76 32Q76 38 70 38H16\"/><path d=\"M36 20V12M60 44V52\"/>" }),
  "shutdown-valve": Object.freeze({ title: "Shutdown valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><circle cx=\"48\" cy=\"32\" r=\"7\" class=\"w\"/><path d=\"M48 32V20\"/><rect x=\"36\" y=\"2\" width=\"24\" height=\"18\" class=\"w\"/><text x=\"48\" y=\"11\" font-size=\"8\" text-anchor=\"middle\" dominant-baseline=\"central\">ESD</text>" }),
  "sight-glass": Object.freeze({ title: "Sight glass P&ID symbol", markup: "<path d=\"M4 32H34\"/><path d=\"M62 32H92\"/><circle cx=\"48\" cy=\"32\" r=\"14\"/><circle cx=\"48\" cy=\"32\" r=\"5\"/>" }),
  "silo": Object.freeze({ title: "Silo or hopper P&ID symbol", markup: "<path d=\"M26 4H70V36L54 54H42L26 36Z\"/><path d=\"M42 54V62M54 54V62\"/>" }),
  "solenoid-valve": Object.freeze({ title: "Solenoid valve P&ID symbol", markup: "<path d=\"M4 32H22\"/><path d=\"M74 32H92\"/><path d=\"M22 18L48 32L22 46Z\"/><path d=\"M74 18L48 32L74 46Z\"/><path d=\"M48 32V20\"/><rect x=\"39\" y=\"3\" width=\"18\" height=\"17\" class=\"w\"/><text x=\"48\" y=\"11.5\" font-size=\"10\" text-anchor=\"middle\" dominant-baseline=\"central\">S</text>" }),
  "spectacle-blind": Object.freeze({ title: "Spectacle blind P&ID symbol", markup: "<path d=\"M4 32H42\"/><path d=\"M54 32H92\"/><path d=\"M42 20V44M54 20V44\"/><path d=\"M48 25V17\"/><circle cx=\"48\" cy=\"32\" r=\"7\" class=\"f\"/><circle cx=\"48\" cy=\"11\" r=\"6\" class=\"w\"/><text x=\"48\" y=\"54\" font-size=\"9\" text-anchor=\"middle\" dominant-baseline=\"central\">NC</text>" }),
  "sphere": Object.freeze({ title: "Sphere P&ID symbol", markup: "<circle cx=\"48\" cy=\"28\" r=\"22\"/><path d=\"M32 44L28 62M64 44L68 62M40 50L40 62M56 50L56 62\"/>" }),
  "steam-trap": Object.freeze({ title: "Steam trap P&ID symbol", markup: "<path d=\"M4 32H34\"/><path d=\"M62 32H92\"/><rect x=\"34\" y=\"18\" width=\"28\" height=\"28\"/><text x=\"48\" y=\"32\" font-size=\"13\" text-anchor=\"middle\" dominant-baseline=\"central\">T</text>" }),
  "temperature-transmitter": Object.freeze({ title: "Temperature transmitter P&ID symbol", markup: "<path d=\"M4 58H92\"/><path d=\"M48 58V47\" stroke-dasharray=\"0\"/><circle cx=\"48\" cy=\"30\" r=\"17\" class=\"w\"/><text x=\"48\" y=\"25\" font-size=\"11\" text-anchor=\"middle\" dominant-baseline=\"central\">TT</text><text x=\"48\" y=\"37\" font-size=\"9\" text-anchor=\"middle\" dominant-baseline=\"central\">101</text><path d=\"M65 30H92\" stroke-dasharray=\"5 3\"/>" }),
  "thermowell": Object.freeze({ title: "Thermowell P&ID symbol", markup: "<path d=\"M4 32H92\"/><path d=\"M48 32V18\"/><circle cx=\"48\" cy=\"12\" r=\"6\"/><text x=\"48\" y=\"50\" font-size=\"10\" text-anchor=\"middle\" dominant-baseline=\"central\">TW</text>" }),
  "three-way-valve": Object.freeze({ title: "Three-way valve P&ID symbol", markup: "<path d=\"M4 26H22\"/><path d=\"M74 26H92\"/><path d=\"M48 52V64\"/><path d=\"M22 12L48 26L22 40Z\"/><path d=\"M74 12L48 26L74 40Z\"/><path d=\"M34 52L48 26L62 52Z\"/>" }),
  "turbine": Object.freeze({ title: "Turbine P&ID symbol", markup: "<path d=\"M4 32H30\"/><path d=\"M66 32H92\"/><path d=\"M30 24L66 12V52L30 40Z\"/>" }),
  "vent": Object.freeze({ title: "Vent P&ID symbol", markup: "<path d=\"M4 32H92\"/><path d=\"M48 32V22\"/><path d=\"M42 22H54L48 16Z\"/><path d=\"M48 16V4\"/><path d=\"M42 4H54\"/>" }),
  "venturi": Object.freeze({ title: "Venturi P&ID symbol", markup: "<path d=\"M4 32H26\"/><path d=\"M70 32H92\"/><path d=\"M26 20L42 28H54L70 20M26 44L42 36H54L70 44\"/><path d=\"M26 20V44M70 20V44\"/>" }),
  "vertical-vessel": Object.freeze({ title: "Vertical vessel P&ID symbol", markup: "<path d=\"M34 14Q34 4 48 4Q62 4 62 14V50Q62 60 48 60Q34 60 34 50Z\"/>" }),
  "y-strainer": Object.freeze({ title: "Y-strainer P&ID symbol", markup: "<path d=\"M4 32H92\"/><path d=\"M40 32L58 54\"/><path d=\"M52 58L64 50\" stroke-width=\"3\"/><path d=\"M44 32L60 50\" stroke-dasharray=\"3 3\"/>" }),
});

export function listPidSymbolIds() {
  return Object.keys(PID_SYMBOLS);
}

function escHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function pidSvgStyleBlock(strokeWidth = 1.9) {
  return `<style>
    .pid-sym path, .pid-sym rect, .pid-sym circle, .pid-sym ellipse {
      fill: none; stroke: currentColor; stroke-width: ${strokeWidth}px;
      stroke-linejoin: round; stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .pid-sym .f { fill: currentColor; stroke: currentColor; }
    .pid-sym .w { fill: #ffffff; }
    .pid-sym text {
      fill: currentColor; stroke: none;
      font-family: 'JetBrains Mono', Inter, sans-serif; font-weight: 700;
    }
  </style>`;
}

function addClassToken(tagStr, token) {
  if (/\bclass="([^"]*)"/.test(tagStr)) {
    return tagStr.replace(/\bclass="([^"]*)"/, (_, cls) => {
      const parts = cls.split(/\s+/).filter(Boolean);
      if (!parts.includes(token)) parts.push(token);
      return `class="${parts.join(' ')}"`;
    });
  }
  return tagStr.replace(/\/?>/, (m) => ` class="${token}"${m}`);
}

export function renderPidSymbol(id, opts = {}) {
  const entry = PID_SYMBOLS[id];
  if (!entry) return '';
  const {
    x = 0,
    y = 0,
    w = 96,
    h = 64,
    color = '#18181b',
    className = '',
    opacity = null,
    opaque = true,
    tagTop = null,
    tagBottom = null,
    ringClass = false,
  } = opts;

  let body = entry.markup;

  if (opaque) {
    body = body.replace(/<(circle|rect)\b[^>]*\/>/g, (tag) => {
      if (/\bclass="[^"]*\bf\b[^"]*"/.test(tag)) return tag;
      return addClassToken(tag, 'w');
    });
    body = body.replace(/<path\b[^>]*\bd="[^"]*Z"[^>]*\/>/gi, (tag) => {
      if (/\bclass="[^"]*\bf\b[^"]*"/.test(tag)) return tag;
      return addClassToken(tag, 'w');
    });
  }

  if (ringClass) {
    body = body.replace(/<(path|rect|circle|ellipse)\b[^>]*\/>/g, (tag) => {
      return addClassToken(tag, 'pdw-node-ring');
    });
  }

  if (tagTop != null || tagBottom != null) {
    let ti = 0;
    body = body.replace(/(<text\b[^>]*>)(.*?)(<\/text>)/g, (full, open, inner, close) => {
      const idx = ti++;
      if (idx === 0 && tagTop != null) return `${open}${escHtml(tagTop)}${close}`;
      if (idx === 1 && tagBottom != null) return `${open}${escHtml(tagBottom)}${close}`;
      return full;
    });
  }

  const sx = w / 96;
  const sy = h / 64;
  const cls = `pid-sym${className ? ' ' + className : ''}`;
  const style = `color:${color}${opacity != null ? `;opacity:${opacity}` : ''}`;
  return `<g class="${cls}" style="${style}" transform="translate(${Number(x).toFixed(1)},${Number(y).toFixed(1)}) scale(${sx.toFixed(4)},${sy.toFixed(4)})">${body}</g>`;
}
