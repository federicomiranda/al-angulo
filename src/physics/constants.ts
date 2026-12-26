/**
 * World units are metres and seconds. The goal line sits at z = 0, the pitch
 * extends towards +z and the net hangs towards -z. Shots travel in -z.
 */
export const GRAVITY = 9.81;

/** Slightly oversized ball: reads better on a phone and fits the toy look. */
export const BALL_R = 0.15;

export const GOAL_W = 7.32;
export const GOAL_H = 2.44;
export const HALF_W = GOAL_W / 2;
export const POST_R = 0.075;
export const POST_X = HALF_W + POST_R;
export const BAR_Y = GOAL_H + POST_R;

/** Net shape: shallow at the top, deeper on the ground. */
export const NET_TOP_D = 1.15;
export const NET_BOTTOM_D = 2.25;

/** Quadratic drag (1/m) for a = -K |v| v. */
export const DRAG_K = 0.0125;
/** Magnus factor for a = K (w x v). A bit above reality: this is an arcade game. */
export const MAGNUS_K = 0.006;
export const SPIN_DECAY = 0.22;

export const MAX_SIDE_SPIN = 62;
/** Metres from the ball to the wall, as the rules say. */
export const WALL_DIST = 9.15;

export const PHYS_DT = 1 / 240;
export const PENALTY_DIST = 11;
