# Kit 3D de CRAFTOS, rendu avec Blender (Cycles). Usage : python kit.py <tache> <dossier> [debut fin]
import bpy, sys, math, os, json, random
from mathutils import Vector, noise
task, out = sys.argv[1], sys.argv[2]; rng = [int(a) for a in sys.argv[3:]]
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
import addon_utils; addon_utils.enable("cycles", default_set=True)
S = bpy.context.scene; R = S.render
def setup(w, h, spp, clear=True):
    R.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = spp; S.cycles.use_denoising = True
    S.cycles.max_bounces = 5; S.cycles.volume_bounces = 0;
    R.use_persistent_data = True
    R.resolution_x, R.resolution_y, R.resolution_percentage = w, h, 100
    R.film_transparent = clear; R.image_settings.file_format = 'PNG'; R.image_settings.color_mode = 'RGBA' if clear else 'RGB'
    S.view_settings.view_transform = 'Standard'
def link(o): S.collection.objects.link(o); return o
def cam(loc, target, lens=50, ortho=None):
    c = bpy.data.cameras.new('c'); o = link(bpy.data.objects.new('c', c)); c.lens = lens
    if ortho: c.type = 'ORTHO'; c.ortho_scale = ortho
    o.location = loc; o.rotation_euler = (Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); S.camera = o; return o
def area(loc, target, size, power, col=(1,1,1)):
    l = bpy.data.lights.new('a','AREA'); l.size = size; l.energy = power; l.color = col
    o = link(bpy.data.objects.new('a', l)); o.location = loc; o.rotation_euler = (Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
class N:
    def __init__(s, tree): s.t = tree; tree.nodes.clear()
    def __call__(s, kind, props={}, **inp):
        n = s.t.nodes.new(kind)
        for k, v in props.items(): setattr(n, k, v)
        for k, v in inp.items():
            k = int(k[1:]) if k[0]=='_' else k.replace('__',' ')
            if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, n.inputs[k])
            else: n.inputs[k].default_value = v
        return n
def ramp(n, fac, stops):
    r = n('ShaderNodeValToRGB', _0=fac); e = r.color_ramp.elements
    while len(e) < len(stops): e.new(.5)
    for el,(p,c) in zip(e, stops): el.position = p
    for el,(p,c) in zip(e, stops): el.color = (*c,1) if len(c)==3 else c
    return r.outputs[0]
def world(stops, k=1):
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; n = N(w.node_tree)
    g = n('ShaderNodeTexCoord').outputs['Generated']; z = n('ShaderNodeSeparateXYZ', _0=g).outputs[2]
    f = n('ShaderNodeMath', {'operation':'MULTIPLY_ADD'}, _0=z, _1=.5, _2=.5).outputs[0]
    b = n('ShaderNodeBackground', Color=ramp(n,f,stops), Strength=k); n('ShaderNodeOutputWorld', Surface=b.outputs[0])
def mat(name, build):
    m = bpy.data.materials.new(name); m.use_nodes = True; n = N(m.node_tree); r = build(n)
    n('ShaderNodeOutputMaterial', **{('Volume' if name.startswith('vol') else 'Surface'): r}); return m
def pbr(n, **k): return n('ShaderNodeBsdfPrincipled', **k).outputs[0]
STUDIO = [(0,(.02,.02,.03)),(.42,(.10,.09,.10)),(.49,(.01,.01,.012)),(.53,(.9,.95,1)),(.66,(.25,.35,.5)),(1,(.9,.95,1))]
def chrome(n):
    h = n('ShaderNodeTexNoise', Vector=n('ShaderNodeTexCoord').outputs['Object'], Scale=2.6, Detail=.6, Distortion=.8).outputs[0]
    b = n('ShaderNodeBump', Height=h, Strength=1.0, Distance=.42).outputs[0]
    return pbr(n, Normal=b, Base__Color=(.92,.93,.95,1), Metallic=1.0, Roughness=.09)
def lava(n, scale=2.2):
    p = n('ShaderNodeTexCoord').outputs['Object']
    t = n('ShaderNodeTexNoise', Vector=p, Scale=scale*1.2, Detail=6.0, Distortion=1.2).outputs[0]
    v = n('ShaderNodeTexVoronoi', {'feature':'DISTANCE_TO_EDGE'}, Vector=n('ShaderNodeVectorMath',{'operation':'ADD'},_0=p,_1=n('ShaderNodeTexNoise',Vector=p,Scale=3.0).outputs[1]).outputs[0], Scale=scale).outputs[0]
    m = n('ShaderNodeMapRange', _0=v, _1=.0, _2=.16, _3=1.0, _4=0.0).outputs[0]
    c = ramp(n, m, [(0,(.02,.008,.006)),(.35,(.5,.02,.0)),(.7,(1,.17,.0)),(1,(1,.72,.12))])
    e = n('ShaderNodeMath',{'operation':'MULTIPLY'},_0=m,_1=5.0).outputs[0]
    bump = n('ShaderNodeBump', Height=t, Strength=.7).outputs[0]
    return pbr(n, Base__Color=(.045,.03,.028,1), Roughness=.55, Normal=bump, Emission__Color=c, Emission__Strength=e)
def gold(n): return pbr(n, Base__Color=(1,.72,.02,1), Metallic=0.0, Roughness=.16, Coat__Weight=1.0)
def emerald(n): return pbr(n, Base__Color=(.0,.72,.2,1), Metallic=.55, Roughness=.14, Coat__Weight=1.0, Emission__Color=(0,.9,.3,1), Emission__Strength=.10)
def shot(path): R.filepath = path; bpy.ops.render.render(write_still=True)

if task == 'glyphs':
    setup(256, 256, 40); world(STUDIO, 1.0)
    chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ÉÈÊÀÇ!?.,'-&#+"
    font = bpy.data.fonts.load(os.path.abspath('dela.ttf'))
    mats = {'chrome':mat('chrome',chrome),'lave':mat('lave',lava),'jaune':mat('jaune',gold),'emeraude':mat('emeraude',emerald)}
    if os.environ.get('SEUL'): mats={os.environ['SEUL']:mats[os.environ['SEUL']]}
    cam((0,-10,-3.2),(0,0,.45),ortho=1.3)
    area((-3,-4,4),(0,0,.4),2,260); area((4,-3,1),(0,0,.4),1,120,(1,.55,.3)); area((0,-5,-3),(0,0,.4),3,60)
    info = {}
    only = rng and chars[rng[0]:rng[1]] or chars
    for i,ch in enumerate(chars):
        if ch not in only: continue
        cu = bpy.data.curves.new('t','FONT'); cu.body = ch; cu.font = font; cu.size = 1.1; cu.extrude = .17; cu.bevel_depth = .022; cu.bevel_resolution = 3; cu.resolution_u = 8
        o = link(bpy.data.objects.new('t',cu)); o.rotation_euler = (math.pi/2,0,0); bpy.context.view_layer.update()
        xs = [v[0] for v in o.bound_box]; o.location.x = -(min(xs)+max(xs))/2; info[ch] = round(max(xs)-min(xs),4)
        for k,m in mats.items():
            cu.materials.clear(); cu.materials.append(m); shot(f'{out}/{k}_{i:02d}.png')
        bpy.data.objects.remove(o)
    json.dump({'chars':chars,'w':info,'scale':1.3}, open(f'{out}/info_{rng[0] if rng else 0}.json','w'))

def seq(n, fn):
    a,b = rng if rng else (0,n)
    for f in range(a,b): fn(f/n); shot(f'{out}/{f:03d}.png')

if task == 'boom':
    setup(320, 320, 48); world([(0,(0,0,0)),(1,(0,0,0))],0); cam((0,-7,.6),(0,0,.25),50)
    area((-3,-4,5),(0,0,0),3,250)
    bpy.ops.mesh.primitive_cube_add(size=5); o = bpy.context.object; P = {}
    def vol(n):
        p = n('ShaderNodeTexCoord').outputs['Object']; m = lambda op,a,b=0.,c=0.: n('ShaderNodeMath',{'operation':op},_0=a,_1=b,_2=c).outputs[0]
        rad = P['r'] = n('ShaderNodeValue'); ev = P['t'] = n('ShaderNodeValue'); heat = P['h'] = n('ShaderNodeValue'); den = P['d'] = n('ShaderNodeValue')
        q = n('ShaderNodeVectorMath',{'operation':'DIVIDE'},_0=p,_1=n('ShaderNodeCombineXYZ',_0=rad.outputs[0],_1=rad.outputs[0],_2=rad.outputs[0]).outputs[0]).outputs[0]
        L = n('ShaderNodeVectorMath',{'operation':'LENGTH'},_0=q).outputs['Value']
        nz = n('ShaderNodeTexNoise',{'noise_dimensions':'4D'},Vector=q,W=ev.outputs[0],Scale=1.9,Detail=7.0,Roughness=.62,Distortion=.5).outputs[0]
        s = m('SUBTRACT', m('MULTIPLY_ADD',nz,2.3,-.35), L)
        d = n('ShaderNodeMapRange',_0=s,_1=0.0,_2=.22).outputs[0]
        hot = m('ADD', m('MULTIPLY',s,1.1), heat.outputs[0])
        col = ramp(n,hot,[(0.1,(.0,.0,.0)),(.35,(.55,.03,.0)),(.6,(1,.2,.01)),(.85,(1,.55,.08)),(1,(1,.86,.5))])
        es = m('MULTIPLY', m('POWER', n('ShaderNodeMapRange',_0=hot,_1=.12,_2=1.0).outputs[0],1.6), m('MULTIPLY',d,16.0))
        return n('ShaderNodeVolumePrincipled',Color=(.09,.075,.07,1),Density=m('MULTIPLY',d,den.outputs[0]),Emission__Color=col,Emission__Strength=es).outputs[0]
    o.data.materials.append(mat('vol',vol))
    if hasattr(S.cycles,'volume_step_rate'): S.cycles.volume_step_rate = 1.5
    def f(t):
        P['r'].outputs[0].default_value = .35+1.35*(1-(1-t)**3.2); P['t'].outputs[0].default_value = t*1.3
        P['h'].outputs[0].default_value = .75-1.25*t**.8; P['d'].outputs[0].default_value = 11*(1-t)**1.6+.02; o.location.z = t*.45
    seq(24,f)

if task == 'debris':
    setup(320,320,24); world([(0,(.35,.08,.02)),(.5,(.15,.1,.09)),(1,(.7,.7,.8))],.9); cam((0,-8,.3),(0,0,.3),40); area((-3,-5,5),(0,0,0),2,500); area((0,0,-2),(0,0,1),1,300,(1,.3,.05))
    random.seed(7); M = mat('lave',lambda n:lava(n,3.0)); L=[]
    for i in range(46):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=random.uniform(.05,.26)*(1.4 if i<8 else 1)); o=bpy.context.object
        for v in o.data.vertices: v.co *= 1+.55*noise.noise(v.co*7+Vector((i*3,0,0)))
        o.data.materials.append(M); a=random.uniform(0,2*math.pi); e=random.uniform(-.15,1.35)
        L.append((o,Vector((math.cos(a)*math.cos(e),math.sin(a)*math.cos(e)*.9,math.sin(e)))*random.uniform(2.2,6),[random.uniform(-9,9) for _ in range(3)]))
    def f(t):
        for o,v,w in L:
            o.location = v*t*1.15+Vector((0,0,-3.6*t*t)); o.rotation_euler=[x*t for x in w]; o.scale=[min(1,.2+t*8)*(1 if t<.8 else 1-(t-.8)*4.5)]*3
    seq(24,f)

if task in('star','diamond','ball'):
    setup(256,256,48); world(STUDIO,1.0); cam((0,-6,.9),(0,0,0),62); area((-3,-4,4),(0,0,0),2,300); area((4,-2,0),(0,0,0),1,160,(1,.4,.2))
    if task=='ball':
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5,radius=1.15); o=bpy.context.object
        for v in o.data.vertices: v.co *= 1+.09*noise.fractal(v.co*1.8,1,2,5)
        for p in o.data.polygons: p.use_smooth=True
        o.data.materials.append(mat('lave',lambda n:lava(n,1.5))); turn=2*math.pi
    else:
        import bmesh; bm=bmesh.new()
        if task=='star':
            pts=[]
            for i in range(10):
                r=1.35 if i%2==0 else .62; a=math.pi/2+i*math.pi/5; pts.append(bm.verts.new((r*math.cos(a),0,r*math.sin(a))))
            f_=bm.verts.new((0,-.42,0)); b_=bm.verts.new((0,.42,0))
            for i in range(10): bm.faces.new((pts[i],pts[(i+1)%10],f_)); bm.faces.new((pts[(i+1)%10],pts[i],b_))
            turn=math.pi
        else:
            k=8; T=[bm.verts.new((.62*math.cos((i+.5)*2*math.pi/k),.62*math.sin((i+.5)*2*math.pi/k),.72)) for i in range(k)]
            G=[bm.verts.new((1.2*math.cos(i*2*math.pi/k),1.2*math.sin(i*2*math.pi/k),.32)) for i in range(k)]; B=bm.verts.new((0,0,-1.2)); bm.faces.new(T)
            for i in range(k):
                j=(i+1)%k; bm.faces.new((G[i],G[j],T[i])); bm.faces.new((T[i],G[j],T[j])); bm.faces.new((G[j],G[i],B))
            turn=2*math.pi/k*2
        bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new('m'); bm.to_mesh(me); o=link(bpy.data.objects.new('m',me))
        bv=o.modifiers.new('b','BEVEL'); bv.width=.02; bv.segments=2
        o.data.materials.append(mat('chrome',lambda n:pbr(n,Base__Color=(.92,.93,.95,1),Metallic=1.0,Roughness=.09)) if task=='star' else mat('dia',lambda n:pbr(n,Base__Color=(.35,.85,1,1),Metallic=.85,Roughness=.03,Coat__Weight=1.0)))
    def f(t): o.rotation_euler=(0,0,turn*t)
    seq(20,f)

if task == 'volcano':
    setup(960,540,28,False)
    world([(0,(.05,.01,.01)),(.49,(.9,.16,.04)),(.54,(.42,.05,.09)),(.66,(.09,.03,.13)),(1,(.012,.01,.05))],.55)
    import bmesh; bm=bmesh.new(); bmesh.ops.create_grid(bm,x_segments=420,y_segments=420,size=30)
    for v in bm.verts:
        x,y=v.co.x,v.co.y; d=math.hypot(x,y-6); a=math.atan2(y-6,x)
        ridge=abs(noise.fractal(Vector((math.cos(a)*2.2,math.sin(a)*2.2,d*.10)),1,2.1,5))
        h=9.2*math.exp(-d/5.2); 
        if d<1.7: h=9.2*math.exp(-1.7/5.2)-(1.7-d)*.75
        v.co.z=h*(1-.34*ridge)+noise.fractal(Vector((x*.32,y*.32,0)),1,2,7)*.55*min(1,.25+d/9)+noise.fractal(Vector((x,y,3))*1.4,1,2,4)*.07
    me=bpy.data.meshes.new('v'); bm.to_mesh(me); o=link(bpy.data.objects.new('v',me))
    for p in me.polygons: p.use_smooth=True
    def rock(n):
        g=n('ShaderNodeTexCoord').outputs['Object']; s=n('ShaderNodeSeparateXYZ',_0=n('ShaderNodeVectorMath',{'operation':'SUBTRACT'},_0=g,_1=(0,6,0)).outputs[0]).outputs
        m=lambda op,a,b=0.,c=0.: n('ShaderNodeMath',{'operation':op},_0=a,_1=b,_2=c).outputs[0]
        d=m('SQRT',m('ADD',m('MULTIPLY',s[0],s[0]),m('MULTIPLY',s[1],s[1])))
        wob=n('ShaderNodeTexNoise',Vector=g,Scale=.75,Detail=5.0).outputs[0]
        ang=m('ADD',m('ARCTAN2',s[1],s[0]),m('MULTIPLY',m('SUBTRACT',wob,.5),.9))
        st=n('ShaderNodeTexNoise',{'noise_dimensions':'1D'},W=m('MULTIPLY',ang,2.3),Scale=1.0,Detail=1.0).outputs[0]
        line=n('ShaderNodeMapRange',_0=m('ABSOLUTE',m('SUBTRACT',st,.5)),_1=.0,_2=.016,_3=1.0,_4=0.0).outputs[0]
        fade=n('ShaderNodeMapRange',_0=d,_1=1.5,_2=12.0,_3=1.0,_4=0.0).outputs[0]
        core=n('ShaderNodeMapRange',_0=d,_1=1.35,_2=1.75,_3=1.0,_4=0.0).outputs[0]
        h=m('MAXIMUM',m('MULTIPLY',line,fade),core)
        c=ramp(n,h,[(0,(0,0,0)),(.25,(.6,.02,0)),(.6,(1,.16,.0)),(1,(1,.55,.08))])
        b=n('ShaderNodeBump',Height=n('ShaderNodeTexNoise',Vector=g,Scale=5.0,Detail=9.0).outputs[0],Strength=.6,Distance=.3).outputs[0]
        return pbr(n,Base__Color=(.035,.028,.034,1),Roughness=.62,Normal=b,Emission__Color=c,Emission__Strength=m('MULTIPLY',h,4.0))
    me.materials.append(mat('rock',rock))
    l=bpy.data.lights.new('p','POINT'); l.energy=1800; l.color=(1,.25,.05); l.shadow_soft_size=1.2; p=link(bpy.data.objects.new('p',l)); p.location=(0,6,9)
    area((-22,-6,12),(0,4,2),8,2600,(.55,.45,1)); area((20,-14,9),(0,2,1),8,900,(1,.35,.2))
    c=cam((0,-17,3.2),(0,6,5),32)
    def f(t):
        c.location=(-3.2+6*t,-18+3.4*t,3.6+.5*t); c.rotation_euler=(Vector((0,6,4.7))-c.location).to_track_quat('-Z','Y').to_euler()
    seq(75,f)
