"""
Brio Gauge enclosure generator (CadQuery 2.x / OCP).

Reads the pristine Fusion export (CAD/source/Car_Gauge_original.step), keeps every
component, the mount arm, the screw holes and the cable route exactly where they are,
and produces:

  * Housing  = original housing body
               - relief pockets where the SOURCE model already collides with a
                 component (BaseBoard rear envelope vs internal top/back chamfer,
                 TFT PCB corner vs top-right slope), component shape + 0.3 mm
               + press-fit cradles (crush ribs / ledges / lips) + snap grooves
               - filleted Warren-truss windows in the back / top / bottom / right walls
                 (left wall kept solid: it is the BaseBoard datum and faces the
                 standoff's wire-exit gaps; mount arm, strut feet, screw holes and
                 the cable route are outside the flat faces and never touched)
  * Faceplate = new front piece (the source model has an open-front box and no
               faceplate body): screen windows with retaining bezels, 8-LED light
               windows with light baffle, two compliant cantilever buttons with
               press-fit tact-switch cages, perimeter skirt with crush ribs + snap bumps.

All modelling is done in the housing's own orthonormal frame ("local frame", derived
from the geometry: X = screen width, Y = screen up, Z = screen normal, +Z = towards
the driver).  Every new solid is transformed back to the original world placement
before the booleans, so the original housing faces are never re-positioned.

Outputs (paths relative to the repo root):
  Car_Gauge.step               assembly: original components + new Housing + Faceplate
  CAD/housing.step, CAD/faceplate.step   (world placement, i.e. assembly position)
  CAD/housing.stl,  CAD/faceplate.stl    (print orientation, sitting on z = 0)
      housing  : left side wall on the bed (needs tree supports for the right-wall
                 ceiling, the mount arm and its struts)
      faceplate: front face on the bed (no supports)
  CAD/previews/*.png           rendered previews (VTK, off-screen)

Run:  python CAD/gauge_enclosure.py [--src path/to/original.step] [--no-previews]
"""
import math
import os
import sys
import argparse

import numpy as np
import cadquery as cq
from OCP.STEPCAFControl import STEPCAFControl_Reader, STEPCAFControl_Writer
from OCP.STEPControl import STEPControl_AsIs, STEPControl_Reader as STEPControl_Reader_
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ColorType
from OCP.TDF import TDF_LabelSequence, TDF_Label
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.Quantity import Quantity_Color, Quantity_TOC_RGB
from OCP.gp import gp_Trsf, gp_Ax3, gp_Pnt, gp_Dir, gp_Vec, gp_Ax1
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.IFSelect import IFSelect_RetDone

# =====================================================================================
# PARAMETERS  (all mm; "local frame" coordinates unless noted)
# =====================================================================================
# --- fits -----------------------------------------------------------------------------
PRESS_INTERF = 0.20      # crush-rib interference on PCB edges (per contact face)
SWITCH_INTERF = 0.10     # per side on the 6x6 tact-switch body (0.2 mm total)
FIT_CLEAR = 0.15         # faceplate skirt -> housing opening clearance per side
GLASS_GAP = 0.05         # bezel ring -> display glass (front stop, ~zero play)
COMP_CLEAR = 0.30        # minimum clearance for non-contact features near components
LEADIN = 0.6             # 45 deg lead-in chamfer on crush ribs

# --- housing --------------------------------------------------------------------------
WALL = 3.0               # existing housing wall (measured, unchanged)
RIB_W = 2.0              # crush rib width
LEDGE_DEPTH = 1.0        # how far a ledge reaches under a PCB edge
SNAP_GROOVE_DEPTH = 0.8  # groove in housing inner wall for faceplate snap bumps
SNAP_GROOVE_W = 2.0
SNAP_LEN = 12.0

# --- truss windows ----------------------------------------------------------------------
TRUSS_SIDE = 23.0        # equilateral lattice pitch (triangle side before shrinking)
STRUT_W = 3.0            # strut width between windows (>= 2.4 required)
TRUSS_RIM = 3.5          # solid rim kept along every flat-face boundary
TRUSS_FILLET = 2.5       # in-plane fillet radius of window corners (>= 2 required)
TRUSS_MIN_INSCRIBED = 7.0  # drop windows that cannot contain a circle of this dia
FRONT_SOLID_BAND = 7.0   # solid band behind the front rim (snap grooves, stiffness)
KEEP_MARGIN = 3.0        # solid margin around cradle features / grooves

# --- faceplate ------------------------------------------------------------------------
FP_T = 2.4               # faceplate thickness
FP_EDGE_FILLET = 1.2     # front perimeter fillet
FP_CORNER_R = 4.5        # plan-view corner radius (= housing vertical edge radius)
SKIRT_T = 1.4            # locating skirt thickness
SKIRT_DEPTH = 3.2        # skirt depth behind the plate
SNAP_BUMP_H = 0.5        # bump height beyond the skirt face (0.35 mm into the wall)
SNAP_BUMP_R = 1.0
CRUSH_RIB_H = FIT_CLEAR + PRESS_INTERF   # skirt crush ribs protrude this far
WIN_MARGIN_TFT = 0.6     # window = modelled active area + margin
WIN_MARGIN_OLED = 0.5
WIN_MARGIN_OLED_TOP = 0.3
WIN_R = 1.5
WIN_CHAMFER = 0.8        # 45 deg bevel on the front edge of the screen windows
BEZEL_INSET = 0.3        # bezel ring stays this far inside the glass outline
LED_WIN = (4.0, 2.4, 1.0)  # LED window w x h x corner radius
LED_BAFFLE_CLEAR = 0.25

# --- compliant buttons -----------------------------------------------------------------
BTN_FLEX_T = 1.0         # flexure thickness (front-flush)
BTN_FLEX_L = 13.0        # flexure free length (>= 12)
BTN_PAD = (8.0, 8.0)     # pad size (X, Y)
BTN_SLOT = 0.6           # air gap around the tab
BTN_NUB_D = 3.0
BTN_NUB_GAP = 0.30       # nub tip -> switch plunger pre-travel (switch travel ~0.25)
BTN_X = 4.0              # switch / pad centre X
BTN_Y_LEFT = -40.0       # nav  (upper)   switch centre Y
BTN_Y_RIGHT = -61.0      # act  (lower)   switch centre Y
# Assumed switch: standard 6x6 mm THT tact switch, body 6.0 x 6.0 x 3.5 mm,
# plunger dia 3.5 mm, total height 5.0 mm, legs on a 6.5 x 4.5 mm grid.
SW_BODY = 6.0
SW_BODY_H = 3.5
SW_TOTAL_H = 5.0
SW_PLUNGER_D = 3.5
SW_LEG_PITCH_Y = 4.5
CAGE_WALL = 1.2

# =====================================================================================
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
DEFAULT_SRC = os.path.join(HERE, "source", "Car_Gauge_original.step")


# ------------------------------------------------------------------------------------
# geometry helpers
# ------------------------------------------------------------------------------------
def box(x0, x1, y0, y1, z0, z1):
    x0, x1 = min(x0, x1), max(x0, x1)
    y0, y1 = min(y0, y1), max(y0, y1)
    z0, z1 = min(z0, z1), max(z0, z1)
    return cq.Solid.makeBox(x1 - x0, y1 - y0, z1 - z0, cq.Vector(x0, y0, z0))


def rbox(x0, x1, y0, y1, z0, z1, r):
    """box with vertical (Z-parallel) edges rounded"""
    w, h = abs(x1 - x0), abs(y1 - y0)
    r = min(r, w / 2 - 1e-3, h / 2 - 1e-3)
    wp = (cq.Workplane("XY", origin=(0, 0, min(z0, z1)))
          .center((x0 + x1) / 2, (y0 + y1) / 2).rect(w, h))
    s = wp.extrude(abs(z1 - z0)).val()
    if r > 0.05:
        s = cq.Workplane().add(s).edges("|Z").fillet(r).val()
    return s


def fuse_all(shapes):
    shapes = [s for s in shapes if s is not None]
    if not shapes:
        return None
    out = shapes[0]
    if len(shapes) > 1:
        out = out.fuse(*shapes[1:]).clean()
    return out


def xform(shape, trsf):
    return cq.Shape.cast(BRepBuilderAPI_Transform(shape.wrapped, trsf, True).Shape())


def single_solid(shape):
    sols = shape.Solids()
    if len(sols) == 1:
        return sols[0]
    sols = sorted(sols, key=lambda s: -s.Volume())
    print(f"   [warn] {len(sols)} solids, keeping largest; dropped "
          f"{[(round(s.Volume(), 3), tuple(round(c, 1) for c in s.Center().toTuple())) for s in sols[1:]]}")
    return sols[0]


# ------------------------------------------------------------------------------------
# STEP I/O
# ------------------------------------------------------------------------------------
def label_name(lab):
    n = TDataStd_Name()
    return n.Get().ToExtString() if lab.FindAttribute(TDataStd_Name.GetID_s(), n) else "?"


def read_doc(path):
    doc = TDocStd_Document(TCollection_ExtendedString("XmlOcaf"))
    r = STEPCAFControl_Reader()
    r.SetNameMode(True)
    r.SetColorMode(True)
    if r.ReadFile(path) != IFSelect_RetDone:
        raise RuntimeError("cannot read " + path)
    r.Transfer(doc)
    st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    return doc, st


def top_components(st):
    free = TDF_LabelSequence()
    st.GetFreeShapes(free)
    root = free.Value(1)
    comps = TDF_LabelSequence()
    st.GetComponents_s(root, comps)
    out = []
    for i in range(1, comps.Length() + 1):
        l = comps.Value(i)
        ref = TDF_Label()
        st.GetReferredShape_s(l, ref)
        out.append((l, ref))
    return root, out


def world_shape(st, inst_label, ref_label):
    loc = st.GetLocation_s(inst_label)
    return cq.Shape.cast(st.GetShape_s(ref_label).Moved(loc))


# =====================================================================================
class Gauge:
    def __init__(self, src):
        self.doc, self.st = read_doc(src)
        self.root, comps = top_components(self.st)
        self.parts = {}
        for inst, ref in comps:
            nm = label_name(ref)
            shp = world_shape(self.st, inst, ref)
            self.parts[nm] = dict(inst=inst, ref=ref, world=shp)
        self.housing_key = [k for k in self.parts if k != "Components"][0]
        self.housing_world = single_solid(self.parts[self.housing_key]["world"])
        self._build_frame()
        # components (world) -> local
        comp_inst, comp_ref = self.parts["Components"]["inst"], self.parts["Components"]["ref"]
        sub = TDF_LabelSequence()
        self.st.GetComponents_s(comp_ref, sub)
        base_loc = self.st.GetLocation_s(comp_inst)
        self.comp_world = {}
        for i in range(1, sub.Length() + 1):
            l = sub.Value(i)
            r = TDF_Label()
            self.st.GetReferredShape_s(l, r)
            loc = base_loc.Multiplied(self.st.GetLocation_s(l))
            self.comp_world[label_name(r)] = cq.Shape.cast(self.st.GetShape_s(r).Moved(loc))
        self.comp_local = {k: xform(v, self.T) for k, v in self.comp_world.items()}
        self.H = xform(self.housing_world, self.T)

    # ---------------------------------------------------------------------------------
    def _build_frame(self):
        # Geometry-derived frame: the two most frequent planar normals of the housing.
        # N = screen normal family, U = width family; sign of N fixed so that the
        # open front of the box points to +N; V = N x U (comes out ~world +Z = up).
        best = {}
        for f in self.housing_world.Faces():
            if f.geomType() != "PLANE":
                continue
            n = f.normalAt()
            v = np.array([n.x, n.y, n.z])
            k = tuple(np.round(v, 2))
            if k not in best or best[k][1] < f.Area():
                best[k] = (v, f.Area())
        cand = sorted(best.values(), key=lambda t: -t[1])
        N = cand[0][0]
        U = None
        for v, a in cand[1:]:
            if abs(np.dot(v, N)) < 0.05:
                U = v
                break
        U = U - N * np.dot(U, N)
        U /= np.linalg.norm(U)
        # choose signs: V must point ~world up (+Z), front (+N) must be the open side
        V = np.cross(N, U)
        if V[2] < 0:
            U = -U
            V = np.cross(N, U)
        self.U, self.V, self.N = U, V, N
        T = gp_Trsf()
        T.SetTransformation(gp_Ax3(gp_Pnt(0, 0, 0), gp_Dir(*N), gp_Dir(*U)))
        self.T = T
        self.Tinv = T.Inverted()
        # verify the front side: the TFT glass must lie at larger local Z than its PCB
        # (checked in main via component positions; flip if needed)

    def to_world(self, s):
        return xform(s, self.Tinv)


# =====================================================================================
# component reference geometry (local frame) -- measured from the model
# =====================================================================================
def measure(g):
    """Collect the reference boxes we need from the component geometry."""
    C = g.comp_local
    m = {}

    def bb(s):
        b = s.BoundingBox()
        return (b.xmin, b.xmax, b.ymin, b.ymax, b.zmin, b.zmax)

    tft = C['2.8" TFT']
    oled = C["2.42-OLED"]
    led = C["WS2812-x8"]
    base = C["BaseBoard"]
    m["tft"] = bb(tft)
    m["oled"] = bb(oled)
    m["led"] = bb(led)
    m["base"] = bb(base)

    # TFT: PCB = the biggest flat solid; glass = top-most solid; active = tft_matrix
    sols = tft.Solids()
    pcb = max(sols, key=lambda s: s.BoundingBox().xlen * s.BoundingBox().ylen
              if s.BoundingBox().zlen < 2.5 else 0)
    m["tft_pcb"] = bb(pcb)
    front = max(sols, key=lambda s: s.BoundingBox().zmax if s.BoundingBox().xlen > 40 else -1e9)
    m["tft_glass"] = bb(front)
    # active area: thin solid ~56 x 42 just under the glass
    act = [s for s in sols if 50 < s.BoundingBox().xlen < 60 and 38 < s.BoundingBox().ylen < 46
           and s.BoundingBox().zlen < 1.0]
    m["tft_active"] = bb(act[0]) if act else None

    # OLED: screen solid has a recessed active face and a glass frame face
    osols = sorted(oled.Solids(), key=lambda s: -s.Volume())
    scr = osols[0]
    m["oled_screen"] = bb(scr)
    zf = [(f.BoundingBox(), f) for f in scr.Faces()
          if f.geomType() == "PLANE" and f.normalAt().z > 0.9 and f.Area() > 20]
    zf.sort(key=lambda t: -t[0].zmax)
    gl = zf[0][0]
    ac = [t[0] for t in zf if t[1].Area() > 1000][0]
    m["oled_glass"] = (gl.xmin, gl.xmax, gl.ymin, gl.ymax, gl.zmin, gl.zmax)
    m["oled_active"] = (ac.xmin, ac.xmax, ac.ymin, ac.ymax, ac.zmin, ac.zmax)
    pcbo = [s for s in oled.Solids() if s.BoundingBox().xlen > 60 and s.BoundingBox().zlen < 2.5]
    m["oled_pcb"] = bb(pcbo[0])

    # LED stick: PCB + 8 LED bodies
    lsols = led.Solids()
    lp = max(lsols, key=lambda s: s.BoundingBox().xlen)
    m["led_pcb"] = bb(lp)
    leds = [bb(s) for s in lsols if s.BoundingBox().xlen < 6 and s.BoundingBox().xlen > 5.2]
    # unique by centre
    cs = sorted({round((b[0] + b[1]) / 2, 1): b for b in leds}.items())
    m["leds"] = [b for _, b in cs]

    # BaseBoard (= 'board' + 'standoff' solids)
    bs = sorted(base.Solids(), key=lambda s: s.BoundingBox().zmin)
    m["base_board"] = bb(bs[0])
    m["base_standoff"] = bb(bs[1]) if len(bs) > 1 else None
    # protoboard plate: thin full-size slab at the front of the board solid
    m["base_plate_z"] = (-142.7, -140.7)  # refined below
    for f in bs[0].Faces():
        if f.geomType() == "PLANE" and f.normalAt().z > 0.9:
            b = f.BoundingBox()
            if b.xlen > 55 and b.ylen > 99:
                m["base_plate_z"] = (None, b.zmax)
    for f in bs[0].Faces():
        if f.geomType() == "PLANE" and f.normalAt().z < -0.9:
            b = f.BoundingBox()
            if b.xlen > 55 and b.ylen > 99:
                m["base_plate_z"] = (b.zmin, m["base_plate_z"][1])
    return m


def housing_ref(g):
    """inner/outer box extents of the housing (local frame)"""
    H = g.H
    r = {}
    planes = []
    for f in H.Faces():
        if f.geomType() == "PLANE" and f.Area() > 1000:
            n = f.normalAt()
            planes.append((n, f.BoundingBox(), f.Area()))

    def find(axis, sign, pick):
        vals = []
        for n, b, a in planes:
            comp = {"x": n.x, "y": n.y, "z": n.z}[axis]
            if comp * sign > 0.99:
                vals.append({"x": (b.xmin + b.xmax) / 2, "y": (b.ymin + b.ymax) / 2,
                             "z": (b.zmin + b.zmax) / 2}[axis])
        return pick(vals)
    # inner faces point inward
    r["xi0"] = find("x", +1, min)    # inner left wall face (normal +X)
    r["xi1"] = find("x", -1, max)    # inner right wall face
    r["xo0"] = find("x", -1, min)
    r["xo1"] = find("x", +1, max)
    r["yi0"] = find("y", +1, min)
    r["yo0"] = find("y", -1, min)
    r["yi1"] = find("y", -1, max)    # inner top
    r["yo1"] = find("y", +1, max)
    r["zbi"] = find("z", +1, min)    # inner back face
    r["zbo"] = find("z", -1, min)
    r["zf"] = H.BoundingBox().zmax   # (arm tip) - front rim found below
    rim = [b for n, b, a in planes if n.z > 0.99 and b.ylen > 100]
    r["zrim"] = rim[0].zmax if rim else None
    return r


# =====================================================================================
# HOUSING features
# =====================================================================================
def housing_reliefs(g):
    """Pockets that fix collisions already present in the source model (housing vs
    components).  For every overlapping piece the colliding component solid itself,
    grown by COMP_CLEAR (union of copies shifted +-COMP_CLEAR along each axis) and
    clipped to the collision zone, is removed from the housing.  Returns a list of
    tool solids (cut one by one).  Applied BEFORE the cradle features are added."""
    rel = []
    c = COMP_CLEAR
    shifts = [(0, 0, 0), (c, 0, 0), (-c, 0, 0), (0, c, 0), (0, -c, 0), (0, 0, c), (0, 0, -c)]
    for cname, comp in g.comp_local.items():
        for sld in comp.Solids():
            try:
                inter = g.H.intersect(sld)
            except Exception:
                continue
            for piece in inter.Solids():
                if piece.Volume() < 1e-6:
                    continue
                b = piece.BoundingBox()
                zone = box(b.xmin - c - 0.01, b.xmax + c + 0.01, b.ymin - c - 0.01, b.ymax + c + 0.01,
                           b.zmin - c - 0.01, b.zmax + c + 0.01)
                for d in shifts:
                    try:
                        t = sld.translate(cq.Vector(*d)).intersect(zone)
                    except Exception:
                        t = None
                    if t is not None and t.Volume() > 1e-6:
                        rel.append(t)
                print(f"   relief for {cname}: {piece.Volume():.3f} mm^3 at X[{b.xmin:.2f},{b.xmax:.2f}] "
                      f"Y[{b.ymin:.2f},{b.ymax:.2f}] Z[{b.zmin:.2f},{b.zmax:.2f}]")
    return rel


def housing_features(m, R):
    """returns (adds, cuts, keepouts_for_truss) in local frame"""
    adds, cuts, keep = [], [], []
    xi0, xi1, yi0, yi1, zb = R["xi0"], R["xi1"], R["yi0"], R["yi1"], R["zbi"]
    zrim = R["zrim"]
    I = PRESS_INTERF

    def rib(x0, x1, y0, y1, z0, z1, lead_axis=None):
        s = box(x0, x1, y0, y1, z0, z1)
        adds.append(s)
        keep.append((x0, x1, y0, y1, z0, z1))
        return s

    # ---------------- TFT -------------------------------------------------------
    px0, px1, py0, py1, pz0, pz1 = m["tft_pcb"]
    pz0l = pz0 - 0.35                            # ledge top: clear of PCB back + solder mask
    base_front = m["base"][5]                    # BaseBoard front face (-122.74)
    ledge_back = base_front + COMP_CLEAR + 0.05  # do not touch the BaseBoard
    # left wall: ledge under PCB edge + crush face on the PCB edge
    for (ya, yb) in [(py0 + 0.5, py0 + 0.5 + RIB_W), (py1 - 6.0, py1 - 6.0 + RIB_W)]:
        rib(xi0, px0 + LEDGE_DEPTH, ya, yb, ledge_back, pz0l)           # ledge
        rib(xi0, px0 + I, ya, yb, pz0, pz1 + 0.4)                       # crush
    # right wall
    for (ya, yb) in [(py0 + 2.0, py0 + 2.0 + RIB_W), (py1 - 16.0, py1 - 16.0 + RIB_W)]:
        rib(px1 - LEDGE_DEPTH, xi1, ya, yb, pz0 - 4.0, pz0l)
        rib(px1 - I, xi1, ya, yb, pz0, pz1 + 0.4)
    # top wall (outside the display frame, X<10 and X>79.6)
    for (xa, xb) in [(3.0, 3.0 + RIB_W + 1), (80.6, 80.6 + RIB_W + 1)]:
        rib(xa, xb, py1 - LEDGE_DEPTH, yi1, ledge_back, pz0l)
        rib(xa, xb, py1 - I, yi1, pz0, pz1 + 0.4)

    # ---------------- OLED ------------------------------------------------------
    ox0, ox1, oy0, oy1, oz0, oz1 = m["oled_pcb"]
    oled_back = oz0 - 0.1                         # PCB is tilted ~0.3 deg: stay below it
    for (xa, xb) in [(30.0, 30.0 + RIB_W + 1), (56.0, 56.0 + RIB_W + 1)]:
        rib(xa, xb, yi0, oy0 + LEDGE_DEPTH, ledge_back, oled_back)       # ledge
        rib(xa, xb, yi0, oy0 + I, oled_back, oz1 + 0.4)                  # crush
    for (ya, yb) in [(-70.0, -70.0 + RIB_W + 1), (-44.0, -44.0 + RIB_W + 1)]:
        rib(ox1 - LEDGE_DEPTH, xi1, ya, yb, oled_back - 4.0, oled_back)
        rib(ox1 - I, xi1, ya, yb, oled_back, oz1 + 0.4)
    # bottom-left corner bracket (left edge locator + ledge)
    rib(ox0 - 2.0, ox0 + LEDGE_DEPTH + 1.0, yi0, oy0 + 6.0, ledge_back, oled_back)
    rib(ox0 - 2.0, ox0 + I, yi0, oy0 + 6.0, oled_back, oz1 + 0.4)

    # ---------------- LED stick -------------------------------------------------
    lx0, lx1, ly0, ly1, lz0, lz1 = m["led_pcb"]
    gapy0 = m["oled_pcb"][3] + 0.4                # stay clear of OLED PCB
    gapy1 = m["tft_pcb"][2] - 0.4                 # stay clear of TFT PCB
    # left support bar from the left wall
    bar_x1 = lx0 + 7.0
    rib(xi0, bar_x1, gapy0, gapy1, ledge_back, lz0)
    rib(lx0, bar_x1, gapy0, ly0 + I, lz0, lz1 - 0.3)       # lower lip (crush)
    rib(lx0, bar_x1, ly1 - I, gapy1, lz0, lz1 - 0.3)       # upper lip (crush)
    rib(lx0 - 1.2, lx0 - 0.1, ly0 + 1.0, ly1 - 1.0, lz0, lz1 - 0.3)  # end stop (0.1 clear)
    # right support from the right wall
    bar_x0 = lx1 - 7.0
    rib(bar_x0, xi1, gapy0, gapy1, lz0 - 5.0, lz0)
    rib(bar_x0, lx1, gapy0, ly0 + I, lz0, lz1 - 0.3)
    rib(bar_x0, lx1, ly1 - I, gapy1, lz0, lz1 - 0.3)
    rib(lx1 + 0.1, lx1 + 1.2, ly0 + 1.0, ly1 - 1.0, lz0, lz1 - 0.3)

    # ---------------- BaseBoard -------------------------------------------------
    bx0, bx1, by0, by1, bz0, bz1 = m["base"]
    pz_back, pz_front = m["base_plate_z"]
    post_front = pz_front - 0.05
    # right-edge crush posts (avoid the standoff's right-side wire gap Y -64..-23
    # and the arm cable notch Y > 0)
    for (ya, yb) in [(-12.0, -7.0), (yi0, yi0 + 6.0)]:
        rib(bx1 - I, bx1 + 4.0, ya, yb, zb, post_front)
    # top-edge crush pads (merge into the internal top/back chamfer)
    for (xa, xb) in [(6.0, 12.0), (38.0, 44.0)]:
        rib(xa, xb, by1 - I, by1 + 6.0, pz_back, post_front)

    # ---------------- faceplate snap grooves ------------------------------------
    zc = zrim - 1.8
    g0, g1 = zc - SNAP_GROOVE_W / 2, zc + SNAP_GROOVE_W / 2
    D = SNAP_GROOVE_DEPTH
    for yc in SNAP_Y:
        cuts.append(box(xi0 - D, xi0 + 0.01, yc - SNAP_LEN / 2, yc + SNAP_LEN / 2, g0, g1))
        cuts.append(box(xi1 - 0.01, xi1 + D, yc - SNAP_LEN / 2, yc + SNAP_LEN / 2, g0, g1))
    for xc in SNAP_X_BOTTOM:
        cuts.append(box(xc - SNAP_LEN / 2, xc + SNAP_LEN / 2, yi0 - D, yi0 + 0.01, g0, g1))
    for xc in SNAP_X_TOP:
        cuts.append(box(xc - SNAP_LEN / 2, xc + SNAP_LEN / 2, yi1 - 0.01, yi1 + D, g0, g1))
    return adds, cuts, keep


SNAP_Y = (-58.0, 2.0)          # snap positions on left/right walls (centre Y)
SNAP_X_BOTTOM = (20.0, 62.0)
SNAP_X_TOP = (20.0,)


# =====================================================================================
# TRUSS windows
# =====================================================================================
class _WallFrame:
    """rigid map between a wall's plane (z = 0, z+ = outward normal) and local coords"""
    def __init__(self, face):
        n = face.normalAt()
        c = face.Center()
        nv = np.array([n.x, n.y, n.z])
        # in-plane "horizontal" axis: perpendicular to the build-up axis (+X in the
        # housing print orientation) so that one lattice edge family is a short
        # horizontal bridge and the other two run at 60 deg (self-supporting).
        up = np.array([1.0, 0, 0])
        if abs(np.dot(up, nv)) > 0.9:
            xd = np.array([0, 0, 1.0])
        else:
            xd = np.cross(nv, up)
            xd /= np.linalg.norm(xd)
        t = gp_Trsf()
        t.SetTransformation(gp_Ax3(gp_Pnt(c.x, c.y, c.z), gp_Dir(*nv), gp_Dir(*xd)))
        self.rG = t
        self.fG = t.Inverted()


def _plane_for_face(face):
    return _WallFrame(face)


def _offset_face(face, d, kind="arc"):
    try:
        ws = face.outerWire().offset2D(d, kind)
    except Exception:
        return None
    if not ws:
        return None
    try:
        faces = [cq.Face.makeFromWires(w) for w in ws]
    except Exception:
        return None
    faces = [f for f in faces if f.isValid() and f.Area() > 1e-3]
    return faces


def truss_cutters(H, face_pred, inner_pred, keep_boxes, label):
    """Build window cutter prisms for one wall.
    face_pred: selects the outer planar face; inner_pred: the matching inner face."""
    outer = [f for f in H.Faces() if f.geomType() == "PLANE" and face_pred(f)]
    inner = [f for f in H.Faces() if f.geomType() == "PLANE" and inner_pred(f)]
    if not outer or not inner:
        print(f"   [truss:{label}] face not found")
        return []
    fo = max(outer, key=lambda f: f.Area())
    fi = max(inner, key=lambda f: f.Area())
    pl = _plane_for_face(fo)
    lo = xform(fo, pl.rG)                  # into plane-local coords (z ~ 0)
    li = xform(fi, pl.rG)
    li = li.translate(cq.Vector(0, 0, -li.Center().z))
    lo = lo.translate(cq.Vector(0, 0, -lo.Center().z))
    # allowed area = (outer ∩ inner) shrunk by the rim
    region = lo.intersect(li)
    rf = [f for f in region.Faces()]
    if not rf:
        return []
    allowed = []
    for f in rf:
        o = _offset_face(f, -TRUSS_RIM, "intersection")
        if o:
            allowed += o
    if not allowed:
        return []
    allowed = cq.Compound.makeCompound(allowed)
    # keep-outs (feature boxes projected into the plane, grown by KEEP_MARGIN)
    kos = []
    for kb in keep_boxes:
        b = box(*kb)
        bl = xform(b, pl.rG).BoundingBox()
        if bl.zmax < -WALL - 6 or bl.zmin > 6:     # far from this wall
            continue
        kos.append(box(bl.xmin - KEEP_MARGIN, bl.xmax + KEEP_MARGIN,
                       bl.ymin - KEEP_MARGIN, bl.ymax + KEEP_MARGIN, -1, 1))
    allowed_solid = allowed
    if kos:
        ko = fuse_all(kos)
        allowed_solid = allowed.cut(ko)
    abb = allowed_solid.BoundingBox()
    # equilateral lattice, one edge family along plane-X (horizontal in print)
    s = TRUSS_SIDE
    h = s * math.sqrt(3) / 2
    inr = s / (2 * math.sqrt(3))
    shrink = (inr - STRUT_W / 2) / inr
    cells = []
    nx = int((abb.xlen) / s) + 3
    ny = int((abb.ylen) / h) + 3
    # centre the lattice on the region
    x00 = (abb.xmin + abb.xmax) / 2 - (nx // 2) * s
    y00 = (abb.ymin + abb.ymax) / 2 - (ny // 2) * h - h / 3
    for j in range(ny):
        for i in range(nx):
            x = x00 + i * s + (s / 2 if j % 2 else 0)
            y = y00 + j * h
            for up in (True, False):
                if up:
                    pts = [(x, y), (x + s, y), (x + s / 2, y + h)]
                else:
                    pts = [(x + s / 2, y + h), (x + s, y), (x + 1.5 * s, y + h)]
                cx = sum(p[0] for p in pts) / 3
                cy = sum(p[1] for p in pts) / 3
                pts = [(cx + (px - cx) * shrink, cy + (py - cy) * shrink) for px, py in pts]
                cells.append(pts)
    cutters = []
    r = TRUSS_FILLET
    for pts in cells:
        cell_pieces = []
        _cell(pts, allowed_solid, abb, r, cell_pieces, pl)
        if cell_pieces:
            cutters.append(max(cell_pieces, key=lambda c: c.Volume()))
    print(f"   [truss:{label}] {len(cutters)} windows")
    return cutters


def _cell(pts, allowed_solid, abb, r, cell_pieces, pl):
    if True:
        tri = cq.Face.makeFromWires(cq.Wire.makePolygon([cq.Vector(p[0], p[1], 0) for p in pts], close=True))
        tb = tri.BoundingBox()
        if tb.xmax < abb.xmin or tb.xmin > abb.xmax or tb.ymax < abb.ymin or tb.ymin > abb.ymax:
            return
        try:
            clip = tri.intersect(allowed_solid)
        except Exception:
            return
        for f in clip.Faces():
            if f.Area() < 4:
                continue
            # size check: must contain a circle of TRUSS_MIN_INSCRIBED
            if not _offset_face(f, -TRUSS_MIN_INSCRIBED / 2, "intersection"):
                continue
            # opening (round convex corners) then closing (round concave corners)
            o1 = _offset_face(f, -r, "intersection")
            if not o1:
                continue
            res = []
            for g in o1:
                o2 = _offset_face(g, r, "arc")
                if o2:
                    for k in o2:
                        o3 = _offset_face(k, 1.0, "arc")
                        o4 = None
                        if o3:
                            o4 = _offset_face(o3[0], -1.0, "arc")
                        res += (o4 if o4 else [k])
            for g in res:
                # make sure we never exceed the clipped cell (closing can grow it)
                try:
                    g2 = g.intersect(f) if g.Area() > f.Area() + 1e-6 else g
                except Exception:
                    g2 = g
                for gf in (g2.Faces() if hasattr(g2, "Faces") else [g2]):
                    prism = cq.Solid.extrudeLinear(gf.translate(cq.Vector(0, 0, 1.0)),
                                                   cq.Vector(0, 0, -(WALL + 2.0)))
                    if any(fc.geomType() not in ("PLANE", "CYLINDER") for fc in prism.Faces()):
                        # offset BSpline edges extrude to SurfaceOfLinearExtrusion,
                        # which does not survive a STEP round trip -> convert to NURBS
                        from OCP.BRepBuilderAPI import BRepBuilderAPI_NurbsConvert
                        prism = cq.Shape.cast(BRepBuilderAPI_NurbsConvert(prism.wrapped, True).Shape())
                    cell_pieces.append(xform(prism, pl.fG))


# =====================================================================================
# FACEPLATE
# =====================================================================================
def faceplate_local(m, R, H_local):
    zb = R["zrim"]                     # back face of plate sits on the rim
    zf = zb + FP_T
    xo0, xo1, yo0, yo1 = R["xo0"], R["xo1"], R["yo0"], R["yo1"]
    xi0, xi1, yi0, yi1 = R["xi0"], R["xi1"], R["yi0"], R["yi1"]

    plate = (cq.Workplane("XY", origin=(0, 0, zb))
             .center((xo0 + xo1) / 2, (yo0 + yo1) / 2)
             .rect(xo1 - xo0, yo1 - yo0).extrude(FP_T)
             .edges("|Z").fillet(FP_CORNER_R)
             .faces(">Z").edges().fillet(FP_EDGE_FILLET)).val()

    adds, cuts = [], []
    tab_clear = []            # volumes the moving tabs need (subtracted from add-ons)

    # ---------------- skirt -----------------------------------------------------
    c = FIT_CLEAR
    sk_o = rbox(xi0 + c, xi1 - c, yi0 + c, yi1 - c, zb - SKIRT_DEPTH, zb + 0.01, 1.5 - c)
    sk_i = rbox(xi0 + c + SKIRT_T, xi1 - c - SKIRT_T, yi0 + c + SKIRT_T, yi1 - c - SKIRT_T,
                zb - SKIRT_DEPTH - 1, zb + 0.02, 0.3)
    skirt = sk_o.cut(sk_i)
    adds.append(skirt)
    # crush ribs (vertical, along -Z) on the skirt
    zc = zb - 1.8
    rh = CRUSH_RIB_H
    for yc in (-70.0, -30.0, 20.0):
        adds.append(box(xi0 + c - rh, xi0 + c + 0.1, yc - 0.5, yc + 0.5, zb - SKIRT_DEPTH + 0.6, zb))
        adds.append(box(xi1 - c - 0.1, xi1 - c + rh, yc - 0.5, yc + 0.5, zb - SKIRT_DEPTH + 0.6, zb))
    for xc in (8.0, 42.0, 76.0):
        adds.append(box(xc - 0.5, xc + 0.5, yi0 + c - rh, yi0 + c + 0.1, zb - SKIRT_DEPTH + 0.6, zb))
    for xc in (8.0, 42.0):
        adds.append(box(xc - 0.5, xc + 0.5, yi1 - c - 0.1, yi1 - c + rh, zb - SKIRT_DEPTH + 0.6, zb))
    # snap bumps: half cylinders along the skirt, protruding SNAP_BUMP_H
    def bump(axis_dir, p0, length):
        cyl = cq.Solid.makeCylinder(SNAP_BUMP_R, length, cq.Vector(*p0), cq.Vector(*axis_dir))
        return cyl
    off = SNAP_BUMP_R - SNAP_BUMP_H
    for yc in SNAP_Y:
        L = SNAP_LEN - 2.0
        adds.append(bump((0, 1, 0), (xi0 + c + off, yc - L / 2, zc), L))
        adds.append(bump((0, 1, 0), (xi1 - c - off, yc - L / 2, zc), L))
    for xc in SNAP_X_BOTTOM:
        L = SNAP_LEN - 2.0
        adds.append(bump((1, 0, 0), (xc - L / 2, yi0 + c + off, zc), L))
    for xc in SNAP_X_TOP:
        L = SNAP_LEN - 2.0
        adds.append(bump((1, 0, 0), (xc - L / 2, yi1 - c - off, zc), L))

    # ---------------- TFT window + bezel ----------------------------------------
    ax0, ax1, ay0, ay1, _, _ = m["tft_active"]
    gx0, gx1, gy0, gy1, _, gz1 = m["tft_glass"]
    w = (ax0 - WIN_MARGIN_TFT, ax1 + WIN_MARGIN_TFT, ay0 - WIN_MARGIN_TFT, ay1 + WIN_MARGIN_TFT)
    ring_o = rbox(gx0 + BEZEL_INSET, gx1 - BEZEL_INSET, gy0 + BEZEL_INSET, gy1 - BEZEL_INSET,
                  gz1 + GLASS_GAP, zb + 0.01, 1.0)
    adds.append(ring_o)
    cuts.append(_window(w, zb, zf, WIN_R, WIN_CHAMFER))
    m["fp_tft_window"] = w

    # ---------------- OLED window + bezel ---------------------------------------
    ax0, ax1, ay0, ay1, _, _ = m["oled_active"]
    gx0, gx1, gy0, gy1, _, gz1 = m["oled_glass"]
    w = (ax0 - WIN_MARGIN_OLED, ax1 + WIN_MARGIN_OLED, ay0 - WIN_MARGIN_OLED, ay1 + WIN_MARGIN_OLED_TOP)
    ring_o = rbox(gx0 + BEZEL_INSET, gx1 - BEZEL_INSET, gy0 + BEZEL_INSET, gy1 - BEZEL_INSET,
                  gz1 + GLASS_GAP, zb + 0.01, 1.0)
    adds.append(ring_o)
    cuts.append(_window(w, zb, zf, WIN_R, WIN_CHAMFER))
    m["fp_oled_window"] = w

    # ---------------- LED windows + light baffle --------------------------------
    lx0, lx1, ly0, ly1, lz0, lz1 = m["led_pcb"]
    leds = m["leds"]
    led_top = max(b[5] for b in leds)
    bx0 = leds[0][0] - 1.4
    bx1 = leds[-1][1] + 1.4
    byc = (leds[0][2] + leds[0][3]) / 2
    bh = (leds[0][3] - leds[0][2]) + 2 * 1.4
    baffle = box(bx0, bx1, byc - bh / 2, byc + bh / 2, lz1 + 0.15, zb + 0.01)
    for b in leds:
        baffle = baffle.cut(box(b[0] - LED_BAFFLE_CLEAR, b[1] + LED_BAFFLE_CLEAR,
                                b[2] - LED_BAFFLE_CLEAR, b[3] + LED_BAFFLE_CLEAR,
                                lz1 - 1, zb + 0.02))
    adds.append(baffle)
    lw, lh, lr = LED_WIN
    led_centres = []
    for b in leds:
        cx, cy = (b[0] + b[1]) / 2, (b[2] + b[3]) / 2
        led_centres.append((cx, cy))
        cuts.append(rbox(cx - lw / 2, cx + lw / 2, cy - lh / 2, cy + lh / 2, zb - 0.5, zf + 0.5, lr))
    m["fp_led_windows"] = led_centres

    # ---------------- compliant buttons -----------------------------------------
    nubs = {}
    for name, yc, root_dir in (("LEFT_nav", BTN_Y_LEFT, +1), ("RIGHT_act", BTN_Y_RIGHT, -1)):
        pw, ph = BTN_PAD
        px0, px1 = BTN_X - pw / 2, BTN_X + pw / 2
        py0, py1 = yc - ph / 2, yc + ph / 2
        # flexure runs from the pad towards the root (root_dir = +1: root above)
        if root_dir > 0:
            fy0, fy1 = py1, py1 + BTN_FLEX_L
        else:
            fy0, fy1 = py0 - BTN_FLEX_L, py0
        S = BTN_SLOT
        fw = pw - 2.0                               # flexure slightly narrower than pad
        fx0, fx1 = BTN_X - fw / 2, BTN_X + fw / 2
        # U-shaped through slot around pad + flexure (root end left attached)
        tab = fuse_all([box(px0, px1, py0, py1, zb - 1, zf + 1),
                        box(fx0, fx1, min(fy0, fy1), max(fy0, fy1), zb - 1, zf + 1)])
        if root_dir > 0:
            outer = fuse_all([box(px0 - S, px1 + S, py0 - S, py1 + S, zb - 1, zf + 1),
                              box(fx0 - S, fx1 + S, py1, fy1, zb - 1, zf + 1)])
        else:
            outer = fuse_all([box(px0 - S, px1 + S, py0 - S, py1 + S, zb - 1, zf + 1),
                              box(fx0 - S, fx1 + S, fy0, py0, zb - 1, zf + 1)])
        slot = outer.cut(tab)
        cuts.append(slot)
        # thin the flexure from the back (front stays flush)
        cuts.append(box(fx0 - S, fx1 + S, min(fy0, fy1) + (0 if root_dir > 0 else -0.01),
                        max(fy0, fy1) + (0.01 if root_dir > 0 else 0), zb - 1, zf - BTN_FLEX_T))
        # finger dimple on the pad front
        cuts.append(cq.Solid.makeSphere(6.0, cq.Vector(BTN_X, yc, zf + 6.0 - 0.45), angleDegrees1=-90, angleDegrees2=90))
        # moving-part clearance envelope
        tab_clear.append(box(px0 - S - 0.6, px1 + S + 0.6,
                             (py0 if root_dir > 0 else fy0) - S - 0.6,
                             (fy1 if root_dir > 0 else py1) + S + 0.6,
                             zb - 0.6, zf + 1))
        # nub
        sw_plunger_top = None
        nub_len = 3.0
        nub = cq.Solid.makeCylinder(BTN_NUB_D / 2, nub_len + 0.01, cq.Vector(BTN_X, yc, zb - nub_len),
                                    cq.Vector(0, 0, 1))
        nub = cq.Workplane().add(nub).faces("<Z").edges().chamfer(0.4).val()
        plunger_top = zb - nub_len - BTN_NUB_GAP
        body_top = plunger_top - (SW_TOTAL_H - SW_BODY_H)
        body_bot = plunger_top - SW_TOTAL_H
        nubs[name] = dict(xy=(BTN_X, yc), nub_tip=zb - nub_len, plunger_top=plunger_top,
                          body=(BTN_X - SW_BODY / 2, BTN_X + SW_BODY / 2, yc - SW_BODY / 2,
                                yc + SW_BODY / 2, body_bot, body_top))
        # ---- switch cage hanging from the fixed faceplate ----
        ci = SW_BODY / 2 - SWITCH_INTERF               # inner half-size (press fit)
        co = ci + CAGE_WALL
        # upper tube: surrounds the tab footprint (outside the slot)
        t_in = (px0 - S - 0.6, px1 + S + 0.6, py0 - S - 0.6, py1 + S + 0.6)
        t_out = (t_in[0] - CAGE_WALL, t_in[1] + CAGE_WALL, t_in[2] - CAGE_WALL, t_in[3] + CAGE_WALL)
        z_tube_end = zb - 2.2
        z_funnel_end = body_top                         # funnel narrows to the stop ring
        tube = box(t_out[0], t_out[1], t_out[2], t_out[3], z_tube_end, zb + 0.01).cut(
            box(*t_in, z_tube_end - 1, zb + 1))
        # funnel = loft between the tube ring and the hug ring (45 deg-ish)
        stop_in = SW_PLUNGER_D / 2 + 0.55               # aperture for plunger
        f_out = cq.Solid.makeLoft([
            cq.Wire.makePolygon([cq.Vector(t_out[0], t_out[2], z_tube_end), cq.Vector(t_out[1], t_out[2], z_tube_end),
                                 cq.Vector(t_out[1], t_out[3], z_tube_end), cq.Vector(t_out[0], t_out[3], z_tube_end)], close=True),
            cq.Wire.makePolygon([cq.Vector(BTN_X - co, yc - co, z_funnel_end), cq.Vector(BTN_X + co, yc - co, z_funnel_end),
                                 cq.Vector(BTN_X + co, yc + co, z_funnel_end), cq.Vector(BTN_X - co, yc + co, z_funnel_end)], close=True)])
        f_in = cq.Solid.makeLoft([
            cq.Wire.makePolygon([cq.Vector(t_in[0], t_in[2], z_tube_end + 0.01), cq.Vector(t_in[1], t_in[2], z_tube_end + 0.01),
                                 cq.Vector(t_in[1], t_in[3], z_tube_end + 0.01), cq.Vector(t_in[0], t_in[3], z_tube_end + 0.01)], close=True),
            cq.Wire.makePolygon([cq.Vector(BTN_X - stop_in, yc - stop_in, z_funnel_end - 0.01), cq.Vector(BTN_X + stop_in, yc - stop_in, z_funnel_end - 0.01),
                                 cq.Vector(BTN_X + stop_in, yc + stop_in, z_funnel_end - 0.01), cq.Vector(BTN_X - stop_in, yc + stop_in, z_funnel_end - 0.01)], close=True)])
        funnel = f_out.cut(f_in)
        # hug walls around the body (press fit), with leg notches in the +-X walls
        hug = box(BTN_X - co, BTN_X + co, yc - co, yc + co, body_bot - 0.6, z_funnel_end + 0.01).cut(
            box(BTN_X - ci, BTN_X + ci, yc - ci, yc + ci, body_bot - 2, z_funnel_end + 1))
        for sy in (-1, 1):
            ly = yc + sy * SW_LEG_PITCH_Y / 2
            for sx in (-1, 1):
                hug = hug.cut(box(BTN_X + sx * (ci - 0.01), BTN_X + sx * (co + 1), ly - 0.8, ly + 0.8,
                                  body_bot - 2, z_funnel_end + 1))
        # retention lips at the back edge of the +-Y walls (snap over the body)
        for sy in (-1, 1):
            y_wall = yc + sy * ci
            lip = box(BTN_X - ci + 0.8, BTN_X + ci - 0.8, y_wall - (0.3 if sy > 0 else 0),
                      y_wall + (0 if sy > 0 else 0.3), body_bot - 0.6, body_bot)
            hug = hug.fuse(lip)
        cage = fuse_all([tube, funnel, hug])
        adds.append(cage)
        adds.append(nub)          # nub belongs to the pad (moving part)

    fp = plate
    add_fixed = fuse_all([a for a in adds])
    # keep moving tabs free of every add-on except the nubs
    nub_list = [a for a in adds if a.BoundingBox().xlen < BTN_NUB_D + 0.1 and a.BoundingBox().ylen < BTN_NUB_D + 0.1]
    fixed = fuse_all([a for a in adds if a not in nub_list])
    fixed = fixed.cut(fuse_all(tab_clear))
    fp = fp.fuse(fixed)
    fp = fp.cut(fuse_all(cuts))
    fp = fp.fuse(fuse_all(nub_list))
    # clear the housing (mount arm passes just in front of the top-right corner)
    for c in H_local_clear(H_local, zb):
        fp = fp.cut(c)
    fp = single_solid(fp.clean())
    m["buttons"] = nubs
    return fp


def H_local_clear(H_local, zb):
    """housing material in front of the rim (the mount-arm tip), plus copies shifted
    by COMP_CLEAR so that cutting them all leaves >= COMP_CLEAR of air."""
    region = box(-50, 150, -150, 150, zb + 0.001, zb + 40)
    part = H_local.intersect(region)
    if part.Volume() < 1e-3:
        return []
    return [part] + [part.translate(cq.Vector(dx, dy, dz)) for dx, dy, dz in
                     [(COMP_CLEAR, 0, 0), (-COMP_CLEAR, 0, 0), (0, COMP_CLEAR, 0),
                      (0, -COMP_CLEAR, 0), (0, 0, -COMP_CLEAR)]]


def _rrect_wire(x0, x1, y0, y1, z, r):
    w = cq.Wire.makePolygon([cq.Vector(x0, y0, z), cq.Vector(x1, y0, z),
                             cq.Vector(x1, y1, z), cq.Vector(x0, y1, z)], close=True)
    f = cq.Face.makeFromWires(w)
    f = f.fillet2D(r, f.Vertices())
    return f.outerWire()


def _window(w, zb, zf, r, ch):
    """through window with rounded corners and a 45 deg bevel on the front edge"""
    x0, x1, y0, y1 = w
    straight = rbox(x0, x1, y0, y1, zb - 3, zf - ch + 0.001, r)
    e = ch + 0.3
    bevel = cq.Solid.makeLoft([_rrect_wire(x0, x1, y0, y1, zf - ch, r),
                               _rrect_wire(x0 - e, x1 + e, y0 - e, y1 + e, zf + 0.3, r + e)],
                              True)
    return straight.fuse(bevel)


# =====================================================================================
# verification helpers
# =====================================================================================
def overlap_volume(part, comp, pad=1.0):
    """sum of intersection volumes between a part and all solids of a component"""
    cb = comp.BoundingBox()
    pb = part.BoundingBox()
    lo = [max(cb.xmin, pb.xmin) - pad, max(cb.ymin, pb.ymin) - pad, max(cb.zmin, pb.zmin) - pad]
    hi = [min(cb.xmax, pb.xmax) + pad, min(cb.ymax, pb.ymax) + pad, min(cb.zmax, pb.zmax) + pad]
    if any(h <= l for l, h in zip(lo, hi)):
        return 0.0, []
    region = box(lo[0], hi[0], lo[1], hi[1], lo[2], hi[2])
    local = part.intersect(region)
    if local.Volume() < 1e-9:
        return 0.0, []
    lb = local.BoundingBox()
    tot, hits = 0.0, []
    for s in comp.Solids():
        sb = s.BoundingBox()
        if (sb.xmax < lb.xmin or sb.xmin > lb.xmax or sb.ymax < lb.ymin or sb.ymin > lb.ymax
                or sb.zmax < lb.zmin or sb.zmin > lb.zmax):
            continue
        try:
            v = local.intersect(s).Volume()
        except Exception:
            v = float("nan")
        if v > 1e-6:
            tot += v
            hits.append((round(v, 3), tuple(round(c, 1) for c in s.Center().toTuple())))
    return tot, hits


def common_volume(a, b):
    """robust overlap volume: plain BOP, then fuzzy BOP (1e-4 .. 1e-2 mm)"""
    for x, y in ((a, b), (b, a)):
        try:
            return x.intersect(y).Volume()
        except Exception:
            pass
    from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
    from OCP.TopTools import TopTools_ListOfShape
    for fz in (1e-4, 1e-3, 1e-2):
        op = BRepAlgoAPI_Common()
        l1, l2 = TopTools_ListOfShape(), TopTools_ListOfShape()
        l1.Append(a.wrapped)
        l2.Append(b.wrapped)
        op.SetArguments(l1)
        op.SetTools(l2)
        op.SetFuzzyValue(fz)
        op.Build()
        if op.IsDone() and not op.Shape().IsNull():
            return cq.Shape.cast(op.Shape()).Volume()
    return float("nan")


def min_gap_between(cutters, limit=8.0):
    """minimum distance between neighbouring truss windows (= min strut width)"""
    best = 1e9
    bbs = [c.BoundingBox() for c in cutters]
    for i in range(len(cutters)):
        for j in range(i + 1, len(cutters)):
            a, b = bbs[i], bbs[j]
            if (a.xmin - limit > b.xmax or b.xmin - limit > a.xmax or a.ymin - limit > b.ymax
                    or b.ymin - limit > a.ymax or a.zmin - limit > b.zmax or b.zmin - limit > a.zmax):
                continue
            d = cutters[i].distance(cutters[j])
            best = min(best, d)
    return best


def print_trsf_housing(g):
    """print orientation: left side wall on the bed (+local X = build up)"""
    t = gp_Trsf()
    t.SetTransformation(gp_Ax3(gp_Pnt(0, 0, 0), gp_Dir(1, 0, 0), gp_Dir(0, 0, 1)))
    return t.Multiplied(g.T)


def print_trsf_faceplate(g):
    """print orientation: front face on the bed (local +Z = build down)"""
    t = gp_Trsf()
    t.SetTransformation(gp_Ax3(gp_Pnt(0, 0, 0), gp_Dir(0, 0, -1), gp_Dir(1, 0, 0)))
    return t.Multiplied(g.T)


def to_bed(shape):
    b = shape.BoundingBox()
    return shape.translate(cq.Vector(-(b.xmin + b.xmax) / 2, -(b.ymin + b.ymax) / 2, -b.zmin))


# =====================================================================================
# assembly writer: edit the original XCAF document in place so that every component
# keeps its original label, name, colour and placement
# =====================================================================================
def write_assembly(g, housing_world, faceplate_world, path):
    st = g.st
    href = g.parts[g.housing_key]["ref"]
    # housing instance has identity placement (checked) -> label shape = world shape
    loc = st.GetLocation_s(g.parts[g.housing_key]["inst"])
    assert loc.IsIdentity(), "housing instance is not at identity; adapt write_assembly"
    st.SetShape(href, housing_world.wrapped)
    TDataStd_Name.Set_s(href, TCollection_ExtendedString("Housing"))
    fl = st.AddShape(faceplate_world.wrapped, False)
    TDataStd_Name.Set_s(fl, TCollection_ExtendedString("Faceplate"))
    comp = st.AddComponent(g.root, fl, TopLoc_Location())
    TDataStd_Name.Set_s(comp, TCollection_ExtendedString("Faceplate:1"))
    ct = XCAFDoc_DocumentTool.ColorTool_s(g.doc.Main())
    ct.SetColor(fl, Quantity_Color(0.12, 0.12, 0.13, Quantity_TOC_RGB), XCAFDoc_ColorType.XCAFDoc_ColorSurf)
    ct.SetColor(href, Quantity_Color(0.55, 0.56, 0.58, Quantity_TOC_RGB), XCAFDoc_ColorType.XCAFDoc_ColorSurf)
    st.UpdateAssemblies()
    w = STEPCAFControl_Writer()
    w.SetNameMode(True)
    w.SetColorMode(True)
    w.Transfer(g.doc, STEPControl_AsIs)
    if w.Write(path) != IFSelect_RetDone:
        raise RuntimeError("STEP write failed: " + path)


def component_transforms(path):
    doc, st = read_doc(path)
    root, comps = top_components(st)
    out = {}
    for inst, ref in comps:
        nm = label_name(ref)
        if nm == "Components":
            sub = TDF_LabelSequence()
            st.GetComponents_s(ref, sub)
            base = st.GetLocation_s(inst)
            for i in range(1, sub.Length() + 1):
                l = sub.Value(i)
                r = TDF_Label()
                st.GetReferredShape_s(l, r)
                t = base.Multiplied(st.GetLocation_s(l)).Transformation()
                b = cq.Shape.cast(st.GetShape_s(r).Moved(base.Multiplied(st.GetLocation_s(l)))).BoundingBox()
                out[label_name(r)] = (np.array([[t.Value(a, c) for c in range(1, 5)] for a in range(1, 4)]),
                                      (b.xmin, b.ymin, b.zmin, b.xmax, b.ymax, b.zmax))
        else:
            out["@" + nm] = None
    return out


# =====================================================================================
def build(src, do_previews=True, out_root=REPO):
    import time
    t0 = time.time()
    g = Gauge(src)
    m = measure(g)
    R = housing_ref(g)
    print(f"frame  U={np.round(g.U, 4)}  V={np.round(g.V, 4)}  N={np.round(g.N, 4)}")
    print("housing box (local): inner X[%.2f,%.2f] Y[%.2f,%.2f] back %.2f rim %.2f" %
          (R["xi0"], R["xi1"], R["yi0"], R["yi1"], R["zbi"], R["zrim"]))
    # sanity: front = +N (TFT glass in front of its PCB, rim in front of back wall)
    assert m["tft_glass"][5] > m["tft_pcb"][5] and R["zrim"] > R["zbi"]

    # ---------------- housing ----------------
    adds, cuts, keep = housing_features(m, R)
    for c in cuts:
        b = c.BoundingBox()
        keep.append((b.xmin, b.xmax, b.ymin, b.ymax, b.zmin, b.zmax))
    keep.append((-20, 110, -100, 60, R["zrim"] - FRONT_SOLID_BAND, R["zrim"] + 1))
    H = g.H
    walls = [
        ("back", lambda f: f.normalAt().z < -0.99 and abs(f.Center().z - R["zbo"]) < 0.2,
                 lambda f: f.normalAt().z > 0.99 and abs(f.Center().z - R["zbi"]) < 0.2),
        ("right", lambda f: f.normalAt().x > 0.99 and abs(f.Center().x - R["xo1"]) < 0.2,
                  lambda f: f.normalAt().x < -0.99 and abs(f.Center().x - R["xi1"]) < 0.2),
        ("top", lambda f: f.normalAt().y > 0.99 and abs(f.Center().y - R["yo1"]) < 0.2,
                lambda f: f.normalAt().y < -0.99 and abs(f.Center().y - R["yi1"]) < 0.2),
        ("bottom", lambda f: f.normalAt().y < -0.99 and abs(f.Center().y - R["yo0"]) < 0.2,
                   lambda f: f.normalAt().y > 0.99 and abs(f.Center().y - R["yi0"]) < 0.2),
    ]
    truss = {}
    for name, po, pi in walls:
        truss[name] = truss_cutters(H, po, pi, keep, name)
    reliefs = housing_reliefs(g)
    all_cut = cuts + [c for v in truss.values() for c in v]
    A_w = g.to_world(fuse_all(adds))
    C_w = g.to_world(cq.Compound.makeCompound(all_cut))
    h0 = g.housing_world
    for t in reliefs:
        h0 = h0.cut(g.to_world(t))
    print(f"relief pockets: removed {g.housing_world.Volume() - h0.Volume():.2f} mm^3 of original housing")
    housing_w = h0.fuse(A_w).cut(C_w).clean()
    housing_w = single_solid(housing_w)
    print(f"housing: valid={housing_w.isValid()} vol={housing_w.Volume():.0f} "
          f"(orig {g.housing_world.Volume():.0f})  [{time.time() - t0:.0f}s]")

    # ---------------- faceplate ----------------
    fp_local = faceplate_local(m, R, H)
    faceplate_w = single_solid(g.to_world(fp_local))
    print(f"faceplate: valid={faceplate_w.isValid()} vol={faceplate_w.Volume():.0f}  [{time.time() - t0:.0f}s]")

    report = {"m": m, "R": R}
    # ---------------- verification ----------------
    print("\n== interference (mm^3) ==")
    inter = {}
    for pname, part in (("Housing", housing_w), ("Housing(original)", g.housing_world),
                        ("Faceplate", faceplate_w)):
        for cname, comp in g.comp_world.items():
            v, hits = overlap_volume(part, comp)
            inter[(pname, cname)] = (v, hits)
            print(f"  {pname:18s} x {cname:10s}: {v:8.3f}  {hits[:6]}")
    # (evaluate in the local frame on the front band only - the full BOP is fragile)
    band = box(-20, 110, -100, 60, R["zrim"] - 8, R["zrim"] + 30)
    v_hf = common_volume(xform(housing_w, g.T).intersect(band), fp_local)
    print(f"  Housing x Faceplate: {v_hf:.3f}  (crush ribs + snap bumps, intended)")
    # per cradle feature: which component it presses into and by how much
    print("  -- per cradle feature (local frame box, overlap mm^3, max penetration mm) --")
    for a in adds:
        ab = a.BoundingBox()
        for cname, comp in g.comp_local.items():
            v, hits = overlap_volume(a, comp, pad=0.01)
            if v > 1e-4:
                ib = None
                for sld in comp.Solids():
                    try:
                        i = a.intersect(sld)
                    except Exception:
                        continue
                    if i.Volume() > 1e-6:
                        b = i.BoundingBox()
                        pen = min(b.xlen, b.ylen, b.zlen)
                        ib = pen if ib is None else max(ib, pen)
                print(f"   X[{ab.xmin:6.1f},{ab.xmax:6.1f}] Y[{ab.ymin:6.1f},{ab.ymax:6.1f}] "
                      f"Z[{ab.zmin:7.1f},{ab.zmax:7.1f}] -> {cname:10s} {v:6.3f}  pen {ib:.3f}")
    report["inter"] = inter

    print("\n== windows ==")
    for nm, act, glass, win in (("TFT", m["tft_active"], m["tft_glass"], m["fp_tft_window"]),
                                ("OLED", m["oled_active"], m["oled_glass"], m["fp_oled_window"])):
        print(f"  {nm}: active X[{act[0]:.2f},{act[1]:.2f}] Y[{act[2]:.2f},{act[3]:.2f}]  window "
              f"X[{win[0]:.2f},{win[1]:.2f}] Y[{win[2]:.2f},{win[3]:.2f}]  margins L/R/B/T "
              f"{act[0]-win[0]:.2f}/{win[1]-act[1]:.2f}/{act[2]-win[2]:.2f}/{win[3]-act[3]:.2f}  "
              f"bezel overlap on glass L/R/B/T {win[0]-glass[0]:.2f}/{glass[1]-win[1]:.2f}/"
              f"{win[2]-glass[2]:.2f}/{glass[3]-win[3]:.2f}")
    leds = m["leds"]
    offs = [max(abs(cx - (b[0] + b[1]) / 2), abs(cy - (b[2] + b[3]) / 2))
            for (cx, cy), b in zip(m["fp_led_windows"], leds)]
    print(f"  LED windows: 8, max centre offset to LED {max(offs):.3f}")
    print("\n== buttons ==")
    for k, b in m["buttons"].items():
        bx = (b["body"][0] + b["body"][1]) / 2
        by = (b["body"][2] + b["body"][3]) / 2
        print(f"  {k}: nub axis ({b['xy'][0]:.2f},{b['xy'][1]:.2f})  switch centre ({bx:.2f},{by:.2f})  "
              f"nub tip z {b['nub_tip']:.2f}  plunger top z {b['plunger_top']:.2f}  pre-travel "
              f"{b['nub_tip'] - b['plunger_top']:.2f}  body z [{b['body'][4]:.2f},{b['body'][5]:.2f}]")
    print("\n== truss ==")
    for k, v in truss.items():
        mg = min_gap_between(v) if len(v) > 1 else 1e9
        if mg < 1e8:
            print(f"  {k}: {len(v)} windows, min strut between windows {mg:.2f} mm")
        else:
            print(f"  {k}: {len(v)} windows")
    report["truss"] = {k: len(v) for k, v in truss.items()}

    # ---------------- export ----------------
    cad = os.path.join(out_root, "CAD")
    os.makedirs(os.path.join(cad, "previews"), exist_ok=True)
    cq.exporters.export(housing_w, os.path.join(cad, "housing.step"))
    cq.exporters.export(faceplate_w, os.path.join(cad, "faceplate.step"))
    hp = to_bed(xform(housing_w, print_trsf_housing(g)))
    fpp = to_bed(xform(faceplate_w, print_trsf_faceplate(g)))
    cq.exporters.export(hp, os.path.join(cad, "housing.stl"), tolerance=0.02, angularTolerance=0.1)
    cq.exporters.export(fpp, os.path.join(cad, "faceplate.stl"), tolerance=0.02, angularTolerance=0.1)
    for nm in ("housing", "faceplate"):
        rd = STEPControl_Reader_()
        rd.ReadFile(os.path.join(cad, nm + ".step"))
        rd.TransferRoots()
        back = cq.Shape.cast(rd.OneShape())
        sv = sum(x.Volume() for x in back.Solids())
        print(f"  STEP round trip {nm}: {len(back.Solids())} solid(s), volume {sv:.1f}, valid={back.isValid()}")
    asm_path = os.path.join(out_root, "Car_Gauge.step")
    write_assembly(g, housing_w, faceplate_w, asm_path)
    print(f"\nwrote {asm_path}  [{time.time() - t0:.0f}s]")

    # ---------------- assembly placement check ----------------
    a = component_transforms(src)
    b = component_transforms(asm_path)
    print("\n== component placement (original vs written) ==")
    for k in a:
        if a[k] is None:
            continue
        dm = np.abs(a[k][0] - b[k][0]).max()
        db = max(abs(x - y) for x, y in zip(a[k][1], b[k][1]))
        print(f"  {k:12s} max |dT| = {dm:.2e}   max |d bbox| = {db:.2e} mm")
    print("  top-level items:", [k for k in b if k.startswith("@")])

    if do_previews:
        previews(g, housing_w, faceplate_w, hp, fpp, os.path.join(cad, "previews"))
    return report


def previews(g, housing_w, faceplate_w, hp, fpp, outdir):
    try:
        import vtk
    except ImportError:
        print("vtk not available, skipping previews")
        return

    def render(items, fn, view, up=(0, 1, 0), size=(1200, 1000), parallel=False, zoom=1.0):
        ren = vtk.vtkRenderer()
        ren.SetBackground(0.97, 0.97, 0.97)
        for shp, col, op in items:
            pd = shp.toVtkPolyData(0.03, 0.15)
            nm = vtk.vtkPolyDataNormals()
            nm.SetInputData(pd)
            nm.SetFeatureAngle(35)
            nm.Update()
            mp = vtk.vtkPolyDataMapper()
            mp.SetInputConnection(nm.GetOutputPort())
            mp.ScalarVisibilityOff()
            ac = vtk.vtkActor()
            ac.SetMapper(mp)
            ac.GetProperty().SetColor(*col)
            ac.GetProperty().SetOpacity(op)
            ac.GetProperty().SetSpecular(0.25)
            ren.AddActor(ac)
            fe = vtk.vtkFeatureEdges()
            fe.SetInputData(pd)
            fe.BoundaryEdgesOn()
            fe.FeatureEdgesOn()
            fe.SetFeatureAngle(40)
            fe.ManifoldEdgesOff()
            fe.NonManifoldEdgesOff()
            fe.Update()
            em = vtk.vtkPolyDataMapper()
            em.SetInputConnection(fe.GetOutputPort())
            em.ScalarVisibilityOff()
            ea = vtk.vtkActor()
            ea.SetMapper(em)
            ea.GetProperty().SetColor(0.1, 0.1, 0.1)
            ea.GetProperty().SetOpacity(min(1, op + 0.2))
            ren.AddActor(ea)
        rw = vtk.vtkRenderWindow()
        rw.SetOffScreenRendering(1)
        rw.AddRenderer(ren)
        rw.SetSize(*size)
        cam = ren.GetActiveCamera()
        cam.SetFocalPoint(0, 0, 0)
        cam.SetPosition(*view)
        cam.SetViewUp(*up)
        if parallel:
            cam.ParallelProjectionOn()
        ren.ResetCamera()
        cam.Zoom(zoom)
        lk = vtk.vtkLightKit()
        lk.AddLightsToRenderer(ren)
        rw.Render()
        w2i = vtk.vtkWindowToImageFilter()
        w2i.SetInput(rw)
        w2i.Update()
        pw = vtk.vtkPNGWriter()
        pw.SetFileName(os.path.join(outdir, fn))
        pw.SetInputConnection(w2i.GetOutputPort())
        pw.Write()

    # previews in the local (screen) frame for readability
    H = xform(housing_w, g.T)
    F = xform(faceplate_w, g.T)
    C = {k: v for k, v in g.comp_local.items()}
    hc, fc = (0.62, 0.63, 0.66), (0.16, 0.16, 0.18)
    cc = {'2.8" TFT': (0.75, 0.2, 0.2), "2.42-OLED": (0.2, 0.3, 0.75),
          "WS2812-x8": (0.2, 0.65, 0.25), "BaseBoard": (0.7, 0.55, 0.15)}
    comps = [(C[k], cc[k], 1) for k in C]
    render([(H, hc, 1), (F, fc, 1)] + comps, "front.png", (0.35, 0.25, 1))
    render([(H, hc, 1)] + comps, "back.png", (-0.45, 0.3, -1))
    render([(H, hc, 1)] + comps, "housing_open_front.png", (0.25, 0.15, 1))
    render([(H, hc, 1)], "housing_back_iso.png", (0.6, -0.35, -1))
    render([(F, fc, 1)], "faceplate_front.png", (0.25, 0.2, 1))
    render([(F, (0.45, 0.45, 0.48), 1)], "faceplate_back.png", (-0.25, 0.2, -1))
    # sections: cut through the button axis (X = BTN_X) and the screen centre (X = 48)
    for xs, fn in ((BTN_X, "section_buttons.png"), (48.0, "section_screens.png")):
        keep_box = box(-200, xs, -300, 300, -400, 100)
        items = [(H.intersect(keep_box), hc, 1), (F.intersect(keep_box), fc, 1)]
        for k in C:
            pieces = []
            for sld in C[k].Solids():
                if sld.BoundingBox().xmin >= xs:
                    continue
                try:
                    pc = sld.intersect(keep_box)
                    if pc.Volume() > 1e-6:
                        pieces.append(pc)
                except Exception:
                    pass
            if pieces:
                items.append((cq.Compound.makeCompound(pieces), cc[k], 1))
        render(items, fn, (1, 0, 0), parallel=True)
    render([(hp, hc, 1)], "print_housing.png", (1, -1, 0.7), up=(0, 0, 1))
    render([(fpp, fc, 1)], "print_faceplate.png", (1, -1, 1.2), up=(0, 0, 1))
    print("previews ->", outdir)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--no-previews", action="store_true")
    args = ap.parse_args()
    build(args.src, not args.no_previews)
