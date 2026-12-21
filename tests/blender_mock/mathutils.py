"""
Shim toi thieu cua `mathutils` (chi dung de test exporter ngoai Blender).
Ngu nghia khop Blender: Quaternion = (w, x, y, z); `a @ b` = xoay b truoc,
roi a (giong ma tran); Quaternion @ Vector xoay vector.
"""
import math


class Vector:
    def __init__(self, values=(0.0, 0.0, 0.0)):
        self.v = [float(x) for x in values]

    def __getitem__(self, i):
        return self.v[i]

    def __iter__(self):
        return iter(self.v)

    def __len__(self):
        return len(self.v)

    @property
    def length(self):
        return math.sqrt(sum(x * x for x in self.v))

    def normalize(self):
        l = self.length or 1.0
        self.v = [x / l for x in self.v]

    def normalized(self):
        r = Vector(self.v)
        r.normalize()
        return r


class Quaternion:
    def __init__(self, wxyz=(1.0, 0.0, 0.0, 0.0)):
        self.w, self.x, self.y, self.z = [float(c) for c in wxyz]

    def normalized(self):
        l = math.sqrt(self.w**2 + self.x**2 + self.y**2 + self.z**2) or 1.0
        return Quaternion((self.w / l, self.x / l, self.y / l, self.z / l))

    def __matmul__(self, other):
        if isinstance(other, Quaternion):
            a, b = self, other
            return Quaternion((
                a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
                a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
                a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
                a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
            ))
        vx, vy, vz = other
        qx, qy, qz, qw = self.x, self.y, self.z, self.w
        tx = 2 * (qy * vz - qz * vy)
        ty = 2 * (qz * vx - qx * vz)
        tz = 2 * (qx * vy - qy * vx)
        return Vector((
            vx + qw * tx + (qy * tz - qz * ty),
            vy + qw * ty + (qz * tx - qx * tz),
            vz + qw * tz + (qx * ty - qy * tx),
        ))


class Matrix:
    """Ma tran 4x4 theo hang; m[row][col]."""

    def __init__(self, rows):
        self.rows = [[float(c) for c in r] for r in rows]

    def __getitem__(self, i):
        return self.rows[i]

    @staticmethod
    def Identity(n=4):
        return Matrix([[1.0 if i == j else 0.0 for j in range(n)]
                       for i in range(n)])

    @staticmethod
    def from_trs(t, q, s):
        w, x, y, z = q.w, q.x, q.y, q.z
        r = [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ]
        rows = []
        for i in range(3):
            rows.append([r[i][0] * s[0], r[i][1] * s[1], r[i][2] * s[2], t[i]])
        rows.append([0.0, 0.0, 0.0, 1.0])
        return Matrix(rows)

    def __matmul__(self, other):
        a, b = self.rows, other.rows
        return Matrix([[sum(a[i][k] * b[k][j] for k in range(4))
                        for j in range(4)] for i in range(4)])

    def to_3x3(self):
        return [r[:3] for r in self.rows[:3]]

    def decompose(self):
        m = self.rows
        t = Vector((m[0][3], m[1][3], m[2][3]))
        sx = math.sqrt(m[0][0]**2 + m[1][0]**2 + m[2][0]**2)
        sy = math.sqrt(m[0][1]**2 + m[1][1]**2 + m[2][1]**2)
        sz = math.sqrt(m[0][2]**2 + m[1][2]**2 + m[2][2]**2)
        r = [[m[i][0] / sx, m[i][1] / sy, m[i][2] / sz] for i in range(3)]
        tr = r[0][0] + r[1][1] + r[2][2]
        if tr > 0:
            s = math.sqrt(tr + 1.0) * 2
            q = Quaternion((0.25 * s, (r[2][1] - r[1][2]) / s,
                            (r[0][2] - r[2][0]) / s, (r[1][0] - r[0][1]) / s))
        elif r[0][0] > r[1][1] and r[0][0] > r[2][2]:
            s = math.sqrt(1.0 + r[0][0] - r[1][1] - r[2][2]) * 2
            q = Quaternion(((r[2][1] - r[1][2]) / s, 0.25 * s,
                            (r[0][1] + r[1][0]) / s, (r[0][2] + r[2][0]) / s))
        elif r[1][1] > r[2][2]:
            s = math.sqrt(1.0 + r[1][1] - r[0][0] - r[2][2]) * 2
            q = Quaternion(((r[0][2] - r[2][0]) / s, (r[0][1] + r[1][0]) / s,
                            0.25 * s, (r[1][2] + r[2][1]) / s))
        else:
            s = math.sqrt(1.0 + r[2][2] - r[0][0] - r[1][1]) * 2
            q = Quaternion(((r[1][0] - r[0][1]) / s, (r[0][2] + r[2][0]) / s,
                            (r[1][2] + r[2][1]) / s, 0.25 * s))
        return t, q.normalized(), Vector((sx, sy, sz))
