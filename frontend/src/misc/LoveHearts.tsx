import {useIsMobile} from '../common/breakpoints';

export function CrystalHeart() {
    return <svg className="love-heart" aria-hidden="true" viewBox="0 0 210 130">
      <defs>
        <path id="l47-body" d="M80 139C73 139 11 95 6 52C1 9 51 -12 80 22C108 -12 160 9 154 52C149 93 88 139 80 139Z"/>
        <radialGradient id="l47-ruby" cx=".38" cy=".23" r=".76" fx=".32" fy=".25">
          <stop stopColor="#ffb0b7"/><stop offset=".28" stopColor="#ff657e"/>
          <stop offset=".59" stopColor="#ff365e"/><stop offset=".81" stopColor="#de1042"/>
          <stop offset=".94" stopColor="#c40940"/><stop offset="1" stopColor="#ff7493"/>
        </radialGradient>
        <radialGradient id="l47-blush">
          <stop stopColor="#ffd7cb" stopOpacity=".94"/><stop offset=".52" stopColor="#ff8e92" stopOpacity=".65"/>
          <stop offset="1" stopColor="#ff4c76" stopOpacity="0"/>
        </radialGradient>
        <linearGradient id="l47-shine" x2=".22" y2="1">
          <stop stopColor="#fff" stopOpacity=".99"/><stop offset="1" stopColor="#fff" stopOpacity=".07"/>
        </linearGradient>
        <radialGradient id="l47-base" cx=".5" cy=".5" r=".5">
          <stop stopColor="#ff5276" stopOpacity=".46"/><stop offset="1" stopColor="#ff8da1" stopOpacity="0"/>
        </radialGradient>
        <clipPath id="l47-clip"><use href="#l47-body"/></clipPath>
        <symbol id="l47-candy" viewBox="0 0 160 144">
          <use href="#l47-body" fill="url(#l47-ruby)"/>
          <g clipPath="url(#l47-clip)">
            <ellipse cx="119" cy="24" rx="42" ry="52" fill="url(#l47-blush)"/>
            <ellipse cx="28" cy="102" rx="52" ry="48" fill="url(#l47-blush)"/>
            <path d="M9 43C12 2 60 -5 79 24Q93 4 120 6" stroke="#ffc1ca" strokeWidth="3" fill="none" opacity=".62"/>
            <path d="M17 39C19 19 47 4 64 16C68 20 62 24 54 24C36 25 28 41 23 46Q16 51 17 39" fill="url(#l47-shine)"/>
            <path d="M92 24C99 10 128 7 138 25C141 33 135 35 128 29C119 21 106 19 98 25Q89 31 92 24" fill="url(#l47-shine)" opacity=".86"/>
            <path d="M147 40Q153 79 91 128Q145 76 147 40" fill="#ffe5db" opacity=".75"/>
            <ellipse cx="17" cy="54" rx="3" ry="4" fill="#fff7ed" opacity=".84"/>
          </g>
        </symbol>
        <symbol id="l47-star" viewBox="0 0 30 38">
          <path d="M15 0C17 14 18 16 30 19C18 21 17 24 15 38C13 24 12 21 0 19C12 16 13 14 15 0" fill="currentColor"/>
        </symbol>
      </defs>
      <ellipse cx="105" cy="120" rx="45" ry="7" fill="url(#l47-base)" opacity=".62"/>
      <g className="love-pulse">
        <use href="#l47-candy" x="45" y="3" width="120" height="108"/>
        <use href="#l47-star" x="136" y="12" width="19" height="25" color="#fffdf5"/>
        <use href="#l47-star" x="150" y="9" width="8" height="10" color="#fffdf5"/>
      </g>
      <g className="love-glints">
        <use href="#l47-star" x="17" y="42" width="16" height="21" color="#ffb043"/>
        <use href="#l47-star" x="31" y="34" width="8" height="11" color="#ff829d"/>
        <use href="#l47-star" x="166" y="69" width="19" height="24" color="#ffac42"/>
        <use href="#l47-star" x="184" y="64" width="8" height="10" color="#ff96af"/>
      </g>
    </svg>;
}

// 两边各在自己的空白区域里飘，窄屏时只留顶部和底部的小爱心。
const desktopHearts = [
    // 距外侧的百分比、距顶部的百分比、大小、倾角
    [28, 10, 28, -23], [70, 19, 15, 17], [18, 30, 19, 23],
    [72, 40, 14, -9], [24, 51, 32, 12], [62, 64, 19, -26],
    [17, 77, 23, 19], [74, 89, 16, -16],
];

const mobileHearts = [
    [55, 11, 22, -23], [94, 19, 13, 17], [48, 28, 16, 23], [50, 96, 15, -16],
];

function HeartField({right}: {right: boolean}) {
    const mobile = useIsMobile();
    const hearts = mobile ? mobileHearts : desktopHearts;
    return <div className={right ? 'love-field love-right' : 'love-field'}>
        {hearts.map(([x, y, size, angle], i) =>
            <svg className="love-candy" key={i} width={size} height={size} style={{
                left: x + '%', top: (right && y < 95 ? y - 4 : y) + '%', rotate: angle + 'deg',
                opacity: [.63, .47, .35, .76][i % 4],
                animationDuration: 3.2 + i % 5 * .65 + 's',
                animationDelay: -i * 1.87 + 's',
            }}>
                <use href="#l47-candy"/>
            </svg>)}
        {Array.from({length: mobile ? 12 : 34}, (_, i) => {
            const size = 5 + i * 7 % 13;
            return <svg key={i} className="love-star" width={size} height={size} style={{
                left: (i * 61.803 + 10) % 100 + '%',
                top: (i * 33.73 + (right ? 9 : 3)) % 100 + '%',
                color: ['#ffb55d', '#fff', '#ff8dad', '#fff'][i % 4],
                animationDuration: 1.5 + i % 5 * .42 + 's',
                animationDelay: -i * 1.87 + 's',
            }}>
                <use href="#l47-star"/>
            </svg>;
        })}
    </div>;
}

export function FloatingHearts() {
    return <div className="love-floating" aria-hidden="true">
        <HeartField right={false}/>
        <HeartField right/>
    </div>;
}
