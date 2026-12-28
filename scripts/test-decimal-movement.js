// Regression test for issue #13: decimal move speeds cause movement stutter.
// Run with: node scripts/test-decimal-movement.js
var fs = require('fs');
var path = require('path');

var objectsPath = path.join(__dirname, '..', 'js', 'rpg_objects.js');
var objectsSource = fs.readFileSync(objectsPath, 'utf8');
var match = objectsSource.match(
    /Game_CharacterBase\.prototype\.distancePerFrame = (function\(\) \{[\s\S]*?\n\};)/
);
if (!match) {
    throw new Error('Could not find Game_CharacterBase.prototype.distancePerFrame in rpg_objects.js');
}
// Load the real implementation from the game source, with $gameMap stubbed.
var distancePerFrame = new Function('$gameMap', 'return ' + match[1])({
    tileWidth: function() { return 48; }
});
var updateMatch = objectsSource.match(
    /Game_CharacterBase\.prototype\.updateMove = (function\(\) \{[\s\S]*?\n\};)/
);
if (!updateMatch) {
    throw new Error('Could not find Game_CharacterBase.prototype.updateMove in rpg_objects.js');
}
var updateMove = new Function('return ' + updateMatch[1])();

function simulate(speed, tiles) {
    var tw = 48;
    var character = {
        _x: tiles,
        _realX: 0,
        realMoveSpeed: function() { return speed; },
        distancePerFrame: distancePerFrame,
        isMoving: function() { return this._realX !== this._x || this._realY !== this._y; },
        screenX: function() { return Math.round(this._realX * tw + tw / 2); },
        refreshBushDepth: function() {},
        updateMove: updateMove
    };

    var deltas = [];
    var previous = character.screenX();
    var frames = 0;
    while (character.isMoving() && frames < 1000) {
        character.updateMove();
        frames++;
        var current = character.screenX();
        deltas.push(current - previous);
        previous = current;
    }
    if (character.isMoving()) {
        throw new Error('Character did not reach the destination at speed ' + speed);
    }
    return { deltas: deltas, frames: frames, tiles: tiles };
}

function unique(values) {
    return values.filter(function(v, i) { return values.indexOf(v) === i; });
}

var failures = 0;
function check(name, condition, detail) {
    if (condition) {
        console.log('PASS  ' + name);
    } else {
        failures++;
        console.log('FAIL  ' + name + ' -- ' + detail);
    }
}

// Integer speeds must keep the exact vanilla distancePerFrame value.
[1, 2, 3, 4, 5, 6].forEach(function(speed) {
    var expected = Math.pow(2, speed) / 256;
    var actual = distancePerFrame.call({ realMoveSpeed: function() { return speed; } });
    check('integer speed ' + speed + ' unchanged',
        actual === expected,
        'expected=' + expected + ' actual=' + actual);
});

// Decimal speeds must move with a constant pixel step so the sprite never stutters.
[3.5, 4.25, 4.5, 4.75, 5.5].forEach(function(speed) {
    var result = simulate(speed, 6);
    var steps = unique(result.deltas);
    var framesPerTile = result.frames / result.tiles;
    check('decimal speed ' + speed + ' has constant pixel step',
        steps.length === 1 && steps[0] > 0,
        'steps=' + steps.join(','));
    check('decimal speed ' + speed + ' takes a whole number of frames per tile',
        Number.isInteger(framesPerTile),
        'frames=' + result.frames + ' for ' + result.tiles + ' tiles');
});

if (failures > 0) {
    console.error(failures + ' check(s) failed');
    process.exit(1);
}
console.log('All movement checks passed.');
