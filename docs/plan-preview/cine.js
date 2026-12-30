// Plan 3 camera pipeline. The room is drawn once with its depth, then:
//   contact shadows (ambient occlusion) are measured from that depth,
//   light beams are integrated through haze and stopped by whatever they hit,
//   the lens adds focus falloff before bloom, tone mapping and film grade.
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

export const BEAM_LAYER = 3;
export const depthUniforms = { tDepth: { value: null }, res: { value: new THREE.Vector2(1, 1) }, iProj: { value: new THREE.Matrix4() }, camM: { value: new THREE.Matrix4() }, seed: { value: 0 } };
const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const VIEWPOS = 'vec3 vp(vec2 q){vec4 p=iProj*vec4(q*2.-1.,texture2D(tDepth,q).r*2.-1.,1.);return p.xyz/p.w;}';
const quad = (o) => new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VS, ...o }));

/** Volumetric beam: for each pixel, integrate scattered light between entering and leaving the cone. */
export function volumeBeamMaterial(steps) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    uniforms: { ...depthUniforms, time: { value: 0 }, gain: { value: 1 }, gobo: { value: 0.6 } },
    vertexShader: `varying vec3 vC,vW;flat varying vec3 A,D;flat varying vec4 K;
      void main(){mat4 m=modelMatrix*instanceMatrix;vec3 o=(m*vec4(0.,0.,0.,1.)).xyz,e=(m*vec4(0.,-1.,0.,1.)).xyz;float L=length(e-o),R=length(m[0].xyz)*.9,r0=.085;
      D=(e-o)/L;float tn=(R-r0)/L;float back=r0/tn;A=o-D*back;K=vec4(tn,back,L+back,float(gl_InstanceID));vC=instanceColor;
      vec4 w=m*vec4(position*vec3(1.12,1.,1.12),1.);w.xyz-=D*(position.y>-.5?.05:0.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying vec3 vC,vW;flat varying vec3 A,D;flat varying vec4 K;uniform sampler2D tDepth;uniform vec2 res;uniform mat4 iProj,camM;uniform float time,gain,gobo,seed;
      float h3(vec3 p){return fract(sin(dot(p,vec3(17.1,113.5,57.7)))*43758.5);}
      float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
      ${VIEWPOS}
      void main(){if(dot(vC,vec3(1.))<.004)discard;vec2 q=gl_FragCoord.xy/res;vec3 ro=cameraPosition,rd=normalize(vW-ro);
        float far=length(vp(q));
        vec3 oa=ro-A;float c2=1./(1.+K.x*K.x),dv=dot(rd,D),ov=dot(oa,D),a=dv*dv-c2,b=dv*ov-dot(rd,oa)*c2,c=ov*ov-dot(oa,oa)*c2,h=b*b-a*c;
        if(h<0.)discard;h=sqrt(h);float t0=(-b-h)/a,t1=(-b+h)/a;if(t0>t1){float s=t0;t0=t1;t1=s;}
        bool i0=ov+t0*dv>0.,i1=ov+t1*dv>0.;
        if(!i0&&!i1)discard;if(!i0){t0=t1;t1=1e4;}else if(!i1){t1=t0;t0=-1e4;}
        // clip to the lit length of the beam and to the first solid surface
        float ta=(K.y-ov)/dv,tb=(K.z-ov)/dv;if(ta>tb){float s=ta;ta=tb;tb=s;}
        t0=max(max(t0,ta),.05);t1=min(min(t1,tb),far);if(t1<=t0)discard;
        float dt=(t1-t0)/${steps.toFixed(1)},j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+seed),sum=0.;
        vec3 ux=normalize(cross(D,vec3(.31,.2,.93))),uy=cross(D,ux);float spin=time*.35*(mod(K.w,2.)*2.-1.)+K.w,cs=cos(spin),sn=sin(spin);
        for(int i=0;i<${steps};i++){vec3 p=ro+rd*(t0+(float(i)+j)*dt),l=p-A;float d=dot(l,D),R=d*K.x;vec2 s=vec2(dot(l,ux),dot(l,uy))/R;float r2=dot(s,s);
          s=mat2(cs,sn,-sn,cs)*s;float g=smoothstep(.36,.66,n3(vec3(s*2.7+K.w*7.,1.)));
          float body=exp(-r2*2.7)*(1.-smoothstep(.72,1.,r2)),hz=n3(p*.55+vec3(time*.1,-time*.03,time*.07))*.6+n3(p*1.9-vec3(time*.14,0.,time*.09))*.4;
          float x=(d-K.y)/(K.z-K.y);
          sum+=body*mix(1.,g*1.9,gobo*smoothstep(.02,.16,x))*(.25+1.7*hz*hz)*(1.-smoothstep(.45,1.,x))/(R*(1.+9.*R));}
        float mu=dot(D,-rd),ph=.38+.62*pow(max(0.,.5+.5*mu),5.)*2.6;
        gl_FragColor=vec4(vC*sum*dt*ph*gain*.085,1.);}`,
  });
}

export class CinePass extends Pass {
  constructor(scene, cam) {
    super();
    Object.assign(this, { scene, cam, focus: 12, aperture: 0, aoRadius: 0.55, ao: 1, half: 0.5, aoOn: true });
    const depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture });
    this.fx = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.occ = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.occ2 = this.occ.clone();
    depthUniforms.tDepth.value = depthTexture;
    this.aoQ = quad({ uniforms: { ...depthUniforms, radius: { value: 0.55 }, scale: { value: 1 } }, fragmentShader: `uniform sampler2D tDepth;uniform mat4 iProj;uniform vec2 res;uniform float radius,scale,seed;varying vec2 u;${VIEWPOS}
      void main(){vec3 p=vp(u);if(-p.z>60.){gl_FragColor=vec4(1.);return;}vec2 t=1./res;
        vec3 l=p-vp(u-vec2(t.x,0.)),r=vp(u+vec2(t.x,0.))-p,d=p-vp(u-vec2(0.,t.y)),e=vp(u+vec2(0.,t.y))-p;
        vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(e.z)?d:e));
        float a0=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+seed),o=0.,rad=min(.22,radius*scale/-p.z);
        for(int i=0;i<12;i++){float k=(float(i)+.6)/12.,a=a0+float(i)*2.39996;vec2 s=vec2(cos(a)*res.y/res.x,sin(a))*k*rad;vec3 v=vp(u+s)-p;float m=dot(v,v);
          o+=max(0.,dot(v,n)-.012+p.z*.0012)/(m+.012)*(1.-smoothstep(.3,1.,m/(radius*radius)))*radius;}
        gl_FragColor=vec4(clamp(1.-o*.21,0.,1.),0.,0.,1.);}` });
    this.blur = quad({ uniforms: { ...depthUniforms, map: { value: null }, dir: { value: new THREE.Vector2() } }, fragmentShader: `uniform sampler2D tDepth,map;uniform mat4 iProj;uniform vec2 dir;varying vec2 u;${VIEWPOS}
      void main(){float z=vp(u).z,s=0.,w=0.;for(int i=-3;i<=3;i++){vec2 q=u+dir*float(i);float k=exp(-float(i*i)*.16-abs(vp(q).z-z)*5./(1.-z*.12));s+=texture2D(map,q).r*k;w+=k;}gl_FragColor=vec4(s/w,0.,0.,1.);}` });
    this.mix = quad({ uniforms: { ...depthUniforms, tMain: { value: this.main.texture }, tFx: { value: this.fx.texture }, tAo: { value: this.occ.texture }, px: { value: new THREE.Vector2() }, ao: { value: 1 }, focus: { value: 12 }, ap: { value: 0 }, haze: { value: new THREE.Color() } },
      fragmentShader: `uniform sampler2D tMain,tFx,tAo,tDepth;uniform mat4 iProj;uniform vec2 px,res;uniform float ao,focus,ap,seed;uniform vec3 haze;varying vec2 u;${VIEWPOS}
      vec3 lit(vec2 q){vec3 c=texture2D(tMain,q).rgb;float l=dot(c,vec3(.3,.59,.11)),o=mix(1.,texture2D(tAo,q).r,ao);o=mix(o,1.,smoothstep(1.4,4.,l));
        vec3 al=clamp(c*1.2,0.,.75);return min(c*max(vec3(o),((o*(2.04*al-.332)+(-4.795*al+.6417))*o+(2.755*al+.6903))*o),vec3(60.));}
      float coc(vec2 q){float z=-vp(q).z;return clamp(abs(1./focus-1./z)*ap,0.,7.);}
      void main(){vec3 c=lit(u);
        if(ap>0.){float r=coc(u),w=1.,a0=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          for(int i=0;i<20;i++){float k=sqrt((float(i)+.5)/20.)*7.,a=a0+float(i)*2.39996;vec2 q=u+vec2(cos(a),sin(a))*k*px;float s=smoothstep(k-1.2,k+1.2,min(coc(q),max(r,.0)*1.6+.4));c+=lit(q)*s;w+=s;}c/=w;}
        vec2 h=1.25/res;vec3 f=texture2D(tFx,u).rgb*.28;for(int i=0;i<4;i++){vec2 o=vec2(i<2?-1.:1.,mod(float(i),2.)<.5?-1.:1.);f+=texture2D(tFx,u+o*h).rgb*.18;}
        c+=f+haze*(1.-exp(vp(u).z*.02));gl_FragColor=vec4(c,1.);}` });
  }
  setSize(w, h) {
    this.main.setSize(w, h);
    const a = Math.max(2, Math.round(w * this.half)), b = Math.max(2, Math.round(h * this.half));
    for (const t of [this.fx, this.occ, this.occ2]) t.setSize(a, b);
    depthUniforms.res.value.set(a, b);
    this.mix.material.uniforms.px.value.set(h / 700 / w, 1 / 700);
  }
  render(gl, write) {
    const { scene, cam } = this, bg = scene.background, D = depthUniforms, auto = gl.autoClear;
    gl.setRenderTarget(this.main); gl.clear(); gl.render(scene, cam);
    D.iProj.value.copy(cam.projectionMatrixInverse); D.camM.value.copy(cam.matrixWorld);
    if (this.aoOn) {
      this.aoQ.material.uniforms.radius.value = this.aoRadius;
      this.aoQ.material.uniforms.scale.value = cam.projectionMatrix.elements[5] * 0.5;
      gl.setRenderTarget(this.occ); this.aoQ.render(gl);
      const B = this.blur.material.uniforms;
      B.map.value = this.occ.texture; B.dir.value.set(1 / this.occ.width, 0); gl.setRenderTarget(this.occ2); this.blur.render(gl);
      B.map.value = this.occ2.texture; B.dir.value.set(0, 1 / this.occ.height); gl.setRenderTarget(this.occ); this.blur.render(gl);
    }
    // beams only
    const mask = cam.layers.mask; cam.layers.set(BEAM_LAYER); scene.background = null;
    gl.setRenderTarget(this.fx); gl.setClearColor(0, 0); gl.clear(); gl.autoClear = false; gl.render(scene, cam); gl.autoClear = auto;
    cam.layers.mask = mask; scene.background = bg;
    const M = this.mix.material.uniforms;
    M.ao.value = this.aoOn ? this.ao : 0; M.focus.value = this.focus; M.ap.value = this.aperture;
    gl.setRenderTarget(this.renderToScreen ? null : write); this.mix.render(gl);
  }
}
