// 콕콕! 실시간 데이터베이스 규칙 (선생님 이메일 __EMAIL__ 자리에 넣어 씀)
export const RTDB_RULES = `{
  "rules": {
    "rooms": {
      "$code": {
        ".read": "auth != null",
        ".write": "auth != null && auth.token.email != null && auth.token.email.toLowerCase() === '__EMAIL__' && (!data.exists() ? newData.child('owner').val() === auth.uid : data.child('owner').val() === auth.uid)",
        ".validate": "$code.matches(/^[0-9]{4}$/)",
        "players": {
          "$num": {
            ".write": "auth != null && ((!data.exists() && newData.child('uid').val() === auth.uid) || (data.exists() && data.child('uid').val() === auth.uid && (!newData.exists() || newData.child('uid').val() === auth.uid)) || root.child('rooms').child($code).child('owner').val() === auth.uid)",
            ".validate": "$num.matches(/^[0-9]{1,2}$/)"
          }
        },
        "stats": {
          "$n": {
            ".write": "auth != null && root.child('rooms').child($code).child('owner').exists()"
          }
        }
      }
    },
    "userRooms": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": "auth != null && auth.uid === $uid"
      }
    },
    "sets": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": "auth != null && auth.uid === $uid"
      }
    }
  }
}`;
