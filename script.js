// 1. Setup WebGL
const canvas = document.getElementById("canvas");
const gl = canvas.getContext("webgl");
gl.enable(gl.DEPTH_TEST);
gl.clearColor(0.95, 0.90, 0.82, 1.0);

// 2. Cube Vertices
const cubeData = [];
function addFace(p0, p1, p2, p3, n) {
    for (const p of [p0, p1, p2, p0, p2, p3]) {
        cubeData.push(p[0], p[1], p[2], n[0], n[1], n[2]);
    }
}
const x0 = -0.5, x1 = 0.5, y0 = -1, y1 = 0, z0 = -0.5, z1 = 0.5;
addFace([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1], [0,0,1]);
addFace([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0], [0,0,-1]);
addFace([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1], [1,0,0]);
addFace([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0], [-1,0,0]);
addFace([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0], [0,1,0]);
addFace([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1], [0,-1,0]);

// 3. Shaders
const vsSource = `
attribute vec3 position;
attribute vec3 normal;
uniform mat4 model;
uniform mat4 viewProj;
varying float light;
void main() {
    gl_Position = viewProj * model * vec4(position, 1.0);
    vec3 n = normalize((model * vec4(normal, 0.0)).xyz);
    light = 0.45 + 0.55 * max(dot(n, normalize(vec3(0.4, 0.8, 0.6))), 0.0);
}`;
const fsSource = `
precision mediump float;
uniform vec4 color;
varying float light;
void main() {
    gl_FragColor = vec4(color.rgb * light, color.a);
}`;

// 4. Create Program
function createShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
    return shader;
}
const program = gl.createProgram();
gl.attachShader(program, createShader(gl.VERTEX_SHADER, vsSource));
gl.attachShader(program, createShader(gl.FRAGMENT_SHADER, fsSource));
gl.linkProgram(program);
gl.useProgram(program);

// 5. Buffer
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cubeData), gl.STATIC_DRAW);
const position = gl.getAttribLocation(program, "position");
gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 24, 0);
gl.enableVertexAttribArray(position);
const normal = gl.getAttribLocation(program, "normal");
gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, 24, 12);
gl.enableVertexAttribArray(normal);
const modelLoc = gl.getUniformLocation(program, "model");
const viewProjLoc = gl.getUniformLocation(program, "viewProj");
const colorLoc = gl.getUniformLocation(program, "color");

// 6. Matrix Functions
function mul(a, b) {
    const r = new Array(16).fill(0);
    for (let col = 0; col < 4; col++)
        for (let row = 0; row < 4; row++)
            for (let k = 0; k < 4; k++)
                r[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k];
    return r;
}
function T(x, y, z) { return [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]; }
function S(x, y, z) { return [x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1]; }
function Rx(a) { const c = Math.cos(a), s = Math.sin(a);
    return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; }
function Ry(a) { const c = Math.cos(a), s = Math.sin(a);
    return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; }
function Rz(a) { const c = Math.cos(a), s = Math.sin(a);
    return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; }
function perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2), d = near - far;
    return [f / aspect,0,0,0, 0,f,0,0, 0,0,(far + near) / d,-1, 0,0,2 * far * near / d,0];
}

// 7. Robot Values
const robot = { x: 0, head: 0, lArm: 0, rArm: 0, lElb: 0, rElb: 0, lLeg: 0, rLeg: 0 };
let walking = false, walkTime = 0, walkDir = 1;
let face = 0;
let camY = 0.5, camX = 0.25;

// --- الألوان بني وبيج ---
const BODY = [0.55, 0.38, 0.22, 1], HEAD = [0.93, 0.85, 0.68, 1];
const ARM = [0.65, 0.48, 0.30, 1], ELBOW = [0.45, 0.30, 0.16, 1];
const LEG = [0.36, 0.24, 0.14, 1], EYE = [0.15, 0.10, 0.05, 1];

// 8. Draw Part
function drawPart(matrix, w, h, d, color) {
    gl.uniformMatrix4fv(modelLoc, false, new Float32Array(mul(matrix, S(w, h, d))));
    gl.uniform4fv(colorLoc, color);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
}

// 9. Draw
function draw() {
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const view = mul(mul(perspective(Math.PI / 4, canvas.width / canvas.height, 0.1, 20), T(0, 0, -2.6)),
                     mul(Rx(camX), Ry(camY)));
    gl.uniformMatrix4fv(viewProjLoc, false, new Float32Array(view));
    const swing = walking ? Math.sin(walkTime) * 0.6 : 0;
    const bob = walking ? Math.abs(Math.sin(walkTime)) * 0.02 : 0;
    const base = mul(T(robot.x, bob, 0), Ry(face));
    drawPart(mul(mul(base, T(-0.08, -0.10, 0)), Rx(-(robot.lLeg + swing))), 0.10, 0.30, 0.10, LEG);
    drawPart(mul(mul(base, T( 0.08, -0.10, 0)), Rx(-(robot.rLeg - swing))), 0.10, 0.30, 0.10, LEG);
    drawPart(mul(base, T(0, 0.30, 0)), 0.30, 0.40, 0.20, BODY);
    const lArmM = mul(mul(mul(base, T(-0.19, 0.28, 0)), Rx(swing * 0.8)), Rz(-robot.lArm));
    const rArmM = mul(mul(mul(base, T( 0.19, 0.28, 0)), Rx(-swing * 0.8)), Rz(robot.rArm));
    drawPart(lArmM, 0.08, 0.20, 0.08, ARM);
    drawPart(rArmM, 0.08, 0.20, 0.08, ARM);
    drawPart(mul(mul(lArmM, T(0, -0.20, 0)), Rx(-robot.lElb)), 0.07, 0.18, 0.07, ELBOW);
    drawPart(mul(mul(rArmM, T(0, -0.20, 0)), Rx(-robot.rElb)), 0.07, 0.18, 0.07, ELBOW);
    const headM = mul(mul(mul(base, T(0, 0.30, 0)), Ry(robot.head)), T(0, 0.22, 0));
    drawPart(headM, 0.22, 0.22, 0.22, HEAD);
    drawPart(mul(headM, T(-0.05, -0.05, 0.11)), 0.04, 0.04, 0.02, EYE);
    drawPart(mul(headM, T( 0.05, -0.05, 0.11)), 0.04, 0.04, 0.02, EYE);
}

// 10. Controls
function change(name, amount) {
    robot[name] += amount;
    if (robot.x > 0.6) robot.x = 0.6;
    if (robot.x < -0.6) robot.x = -0.6;
}
function rotateView(dy, dx) { camY += dy; camX += dx; }
canvas.addEventListener("mousemove", function (e) {
    if (e.buttons === 1) {
        camY += e.movementX * 0.01;
        camX += e.movementY * 0.01;
    }
});
function startWalk() { walking = true; }
function stopWalk() { walking = false; }
function resetRobot() {
    for (const key in robot) robot[key] = 0;
    walking = false; walkTime = 0; walkDir = 1; face = 0;
    camY = 0.5; camX = 0.25;
}

// 11. Animation Loop
function animate() {
    if (walking) {
        walkTime += 0.15;
        robot.x += walkDir * 0.005;
        if (robot.x > 0.6) walkDir = -1;
        if (robot.x < -0.6) walkDir = 1;
    }
    face += ((walking ? walkDir * Math.PI / 2 : 0) - face) * 0.1;
    draw();
    requestAnimationFrame(animate);
}
animate();