// ZXing 0.21.3 (Reed-Solomon), ts-custom-error 3.3.1. Licencias en assets/code-licenses.txt.
(function () {
    // node_modules/ts-custom-error/dist/custom-error.mjs
    function fixProto(target, prototype) {
        var setPrototypeOf = Object.setPrototypeOf;
        setPrototypeOf ? setPrototypeOf(target, prototype) : target.__proto__ = prototype;
    }
    function fixStack(target, fn) {
        if (fn === void 0) {
            fn = target.constructor;
        }
        var captureStackTrace = Error.captureStackTrace;
        captureStackTrace && captureStackTrace(target, fn);
    }
    var __extends = /* @__PURE__ */ (function () {
        var _extendStatics = function extendStatics(d, b) {
            _extendStatics = Object.setPrototypeOf || {
                __proto__: []
            } instanceof Array && function (d2, b2) {
                d2.__proto__ = b2;
            } || function (d2, b2) {
                for (var p in b2) {
                    if (Object.prototype.hasOwnProperty.call(b2, p))
                        d2[p] = b2[p];
                }
            };
            return _extendStatics(d, b);
        };
        return function (d, b) {
            if (typeof b !== "function" && b !== null)
                throw new TypeError("Class extends value " + String(b) + " is not a constructor or null");
            _extendStatics(d, b);
            function __() {
                this.constructor = d;
            }
            d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
        };
    })();
    var CustomError = (function (_super) {
        __extends(CustomError2, _super);
        function CustomError2(message, options) {
            var _newTarget = this.constructor;
            var _this = _super.call(this, message, options) || this;
            Object.defineProperty(_this, "name", {
                value: _newTarget.name,
                enumerable: false,
                configurable: true
            });
            fixProto(_this, _newTarget.prototype);
            fixStack(_this);
            return _this;
        }
        return CustomError2;
    })(Error);
    // package/esm/core/Exception.js
    var __extends2 = /* @__PURE__ */ (function () {
        var extendStatics = function (d, b) {
            extendStatics = Object.setPrototypeOf || { __proto__: [] } instanceof Array && function (d2, b2) {
                d2.__proto__ = b2;
            } || function (d2, b2) {
                for (var p in b2)
                    if (b2.hasOwnProperty(p))
                        d2[p] = b2[p];
            };
            return extendStatics(d, b);
        };
        return function (d, b) {
            extendStatics(d, b);
            function __() {
                this.constructor = d;
            }
            d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
        };
    })();
    var Exception = (
    /** @class */
    (function (_super) {
        __extends2(Exception2, _super);
        function Exception2(message) {
            if (message === void 0) {
                message = void 0;
            }
            var _this = _super.call(this, message) || this;
            _this.message = message;
            return _this;
        }
        Exception2.prototype.getKind = function () {
            var ex = this.constructor;
            return ex.kind;
        };
        Exception2.kind = "Exception";
        return Exception2;
    })(CustomError));
    var Exception_default = Exception;
    // package/esm/core/IllegalArgumentException.js
    var __extends3 = /* @__PURE__ */ (function () {
        var extendStatics = function (d, b) {
            extendStatics = Object.setPrototypeOf || { __proto__: [] } instanceof Array && function (d2, b2) {
                d2.__proto__ = b2;
            } || function (d2, b2) {
                for (var p in b2)
                    if (b2.hasOwnProperty(p))
                        d2[p] = b2[p];
            };
            return extendStatics(d, b);
        };
        return function (d, b) {
            extendStatics(d, b);
            function __() {
                this.constructor = d;
            }
            d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
        };
    })();
    var IllegalArgumentException = (
    /** @class */
    (function (_super) {
        __extends3(IllegalArgumentException2, _super);
        function IllegalArgumentException2() {
            return _super !== null && _super.apply(this, arguments) || this;
        }
        IllegalArgumentException2.kind = "IllegalArgumentException";
        return IllegalArgumentException2;
    })(Exception_default));
    var IllegalArgumentException_default = IllegalArgumentException;
    // package/esm/core/common/reedsolomon/AbstractGenericGF.js
    var AbstractGenericGF = (
    /** @class */
    (function () {
        function AbstractGenericGF2() {
        }
        AbstractGenericGF2.prototype.exp = function (a) {
            return this.expTable[a];
        };
        AbstractGenericGF2.prototype.log = function (a) {
            if (a === 0) {
                throw new IllegalArgumentException_default();
            }
            return this.logTable[a];
        };
        AbstractGenericGF2.addOrSubtract = function (a, b) {
            return a ^ b;
        };
        return AbstractGenericGF2;
    })());
    var AbstractGenericGF_default = AbstractGenericGF;
    // package/esm/core/util/System.js
    var System = (
    /** @class */
    (function () {
        function System2() {
        }
        System2.arraycopy = function (src, srcPos, dest, destPos, length) {
            while (length--) {
                dest[destPos++] = src[srcPos++];
            }
        };
        System2.currentTimeMillis = function () {
            return Date.now();
        };
        return System2;
    })());
    var System_default = System;
    // package/esm/core/common/reedsolomon/GenericGFPoly.js
    var GenericGFPoly = (
    /** @class */
    (function () {
        function GenericGFPoly2(field2, coefficients) {
            if (coefficients.length === 0) {
                throw new IllegalArgumentException_default();
            }
            this.field = field2;
            var coefficientsLength = coefficients.length;
            if (coefficientsLength > 1 && coefficients[0] === 0) {
                var firstNonZero = 1;
                while (firstNonZero < coefficientsLength && coefficients[firstNonZero] === 0) {
                    firstNonZero++;
                }
                if (firstNonZero === coefficientsLength) {
                    this.coefficients = Int32Array.from([0]);
                }
                else {
                    this.coefficients = new Int32Array(coefficientsLength - firstNonZero);
                    System_default.arraycopy(coefficients, firstNonZero, this.coefficients, 0, this.coefficients.length);
                }
            }
            else {
                this.coefficients = coefficients;
            }
        }
        GenericGFPoly2.prototype.getCoefficients = function () {
            return this.coefficients;
        };
        GenericGFPoly2.prototype.getDegree = function () {
            return this.coefficients.length - 1;
        };
        GenericGFPoly2.prototype.isZero = function () {
            return this.coefficients[0] === 0;
        };
        GenericGFPoly2.prototype.getCoefficient = function (degree) {
            return this.coefficients[this.coefficients.length - 1 - degree];
        };
        GenericGFPoly2.prototype.evaluateAt = function (a) {
            if (a === 0) {
                return this.getCoefficient(0);
            }
            var coefficients = this.coefficients;
            var result;
            if (a === 1) {
                result = 0;
                for (var i = 0, length_1 = coefficients.length; i !== length_1; i++) {
                    var coefficient = coefficients[i];
                    result = AbstractGenericGF_default.addOrSubtract(result, coefficient);
                }
                return result;
            }
            result = coefficients[0];
            var size = coefficients.length;
            var field2 = this.field;
            for (var i = 1; i < size; i++) {
                result = AbstractGenericGF_default.addOrSubtract(field2.multiply(a, result), coefficients[i]);
            }
            return result;
        };
        GenericGFPoly2.prototype.addOrSubtract = function (other) {
            if (!this.field.equals(other.field)) {
                throw new IllegalArgumentException_default("GenericGFPolys do not have same GenericGF field");
            }
            if (this.isZero()) {
                return other;
            }
            if (other.isZero()) {
                return this;
            }
            var smallerCoefficients = this.coefficients;
            var largerCoefficients = other.coefficients;
            if (smallerCoefficients.length > largerCoefficients.length) {
                var temp = smallerCoefficients;
                smallerCoefficients = largerCoefficients;
                largerCoefficients = temp;
            }
            var sumDiff = new Int32Array(largerCoefficients.length);
            var lengthDiff = largerCoefficients.length - smallerCoefficients.length;
            System_default.arraycopy(largerCoefficients, 0, sumDiff, 0, lengthDiff);
            for (var i = lengthDiff; i < largerCoefficients.length; i++) {
                sumDiff[i] = AbstractGenericGF_default.addOrSubtract(smallerCoefficients[i - lengthDiff], largerCoefficients[i]);
            }
            return new GenericGFPoly2(this.field, sumDiff);
        };
        GenericGFPoly2.prototype.multiply = function (other) {
            if (!this.field.equals(other.field)) {
                throw new IllegalArgumentException_default("GenericGFPolys do not have same GenericGF field");
            }
            if (this.isZero() || other.isZero()) {
                return this.field.getZero();
            }
            var aCoefficients = this.coefficients;
            var aLength = aCoefficients.length;
            var bCoefficients = other.coefficients;
            var bLength = bCoefficients.length;
            var product = new Int32Array(aLength + bLength - 1);
            var field2 = this.field;
            for (var i = 0; i < aLength; i++) {
                var aCoeff = aCoefficients[i];
                for (var j = 0; j < bLength; j++) {
                    product[i + j] = AbstractGenericGF_default.addOrSubtract(product[i + j], field2.multiply(aCoeff, bCoefficients[j]));
                }
            }
            return new GenericGFPoly2(field2, product);
        };
        GenericGFPoly2.prototype.multiplyScalar = function (scalar) {
            if (scalar === 0) {
                return this.field.getZero();
            }
            if (scalar === 1) {
                return this;
            }
            var size = this.coefficients.length;
            var field2 = this.field;
            var product = new Int32Array(size);
            var coefficients = this.coefficients;
            for (var i = 0; i < size; i++) {
                product[i] = field2.multiply(coefficients[i], scalar);
            }
            return new GenericGFPoly2(field2, product);
        };
        GenericGFPoly2.prototype.multiplyByMonomial = function (degree, coefficient) {
            if (degree < 0) {
                throw new IllegalArgumentException_default();
            }
            if (coefficient === 0) {
                return this.field.getZero();
            }
            var coefficients = this.coefficients;
            var size = coefficients.length;
            var product = new Int32Array(size + degree);
            var field2 = this.field;
            for (var i = 0; i < size; i++) {
                product[i] = field2.multiply(coefficients[i], coefficient);
            }
            return new GenericGFPoly2(field2, product);
        };
        GenericGFPoly2.prototype.divide = function (other) {
            if (!this.field.equals(other.field)) {
                throw new IllegalArgumentException_default("GenericGFPolys do not have same GenericGF field");
            }
            if (other.isZero()) {
                throw new IllegalArgumentException_default("Divide by 0");
            }
            var field2 = this.field;
            var quotient = field2.getZero();
            var remainder = this;
            var denominatorLeadingTerm = other.getCoefficient(other.getDegree());
            var inverseDenominatorLeadingTerm = field2.inverse(denominatorLeadingTerm);
            while (remainder.getDegree() >= other.getDegree() && !remainder.isZero()) {
                var degreeDifference = remainder.getDegree() - other.getDegree();
                var scale = field2.multiply(remainder.getCoefficient(remainder.getDegree()), inverseDenominatorLeadingTerm);
                var term = other.multiplyByMonomial(degreeDifference, scale);
                var iterationQuotient = field2.buildMonomial(degreeDifference, scale);
                quotient = quotient.addOrSubtract(iterationQuotient);
                remainder = remainder.addOrSubtract(term);
            }
            return [quotient, remainder];
        };
        GenericGFPoly2.prototype.toString = function () {
            var result = "";
            for (var degree = this.getDegree(); degree >= 0; degree--) {
                var coefficient = this.getCoefficient(degree);
                if (coefficient !== 0) {
                    if (coefficient < 0) {
                        result += " - ";
                        coefficient = -coefficient;
                    }
                    else {
                        if (result.length > 0) {
                            result += " + ";
                        }
                    }
                    if (degree === 0 || coefficient !== 1) {
                        var alphaPower = this.field.log(coefficient);
                        if (alphaPower === 0) {
                            result += "1";
                        }
                        else if (alphaPower === 1) {
                            result += "a";
                        }
                        else {
                            result += "a^";
                            result += alphaPower;
                        }
                    }
                    if (degree !== 0) {
                        if (degree === 1) {
                            result += "x";
                        }
                        else {
                            result += "x^";
                            result += degree;
                        }
                    }
                }
            }
            return result;
        };
        return GenericGFPoly2;
    })());
    var GenericGFPoly_default = GenericGFPoly;
    // package/esm/core/util/Integer.js
    var Integer = (
    /** @class */
    (function () {
        function Integer2() {
        }
        Integer2.numberOfTrailingZeros = function (i) {
            var y;
            if (i === 0)
                return 32;
            var n = 31;
            y = i << 16;
            if (y !== 0) {
                n -= 16;
                i = y;
            }
            y = i << 8;
            if (y !== 0) {
                n -= 8;
                i = y;
            }
            y = i << 4;
            if (y !== 0) {
                n -= 4;
                i = y;
            }
            y = i << 2;
            if (y !== 0) {
                n -= 2;
                i = y;
            }
            return n - (i << 1 >>> 31);
        };
        Integer2.numberOfLeadingZeros = function (i) {
            if (i === 0) {
                return 32;
            }
            var n = 1;
            if (i >>> 16 === 0) {
                n += 16;
                i <<= 16;
            }
            if (i >>> 24 === 0) {
                n += 8;
                i <<= 8;
            }
            if (i >>> 28 === 0) {
                n += 4;
                i <<= 4;
            }
            if (i >>> 30 === 0) {
                n += 2;
                i <<= 2;
            }
            n -= i >>> 31;
            return n;
        };
        Integer2.toHexString = function (i) {
            return i.toString(16);
        };
        Integer2.toBinaryString = function (intNumber) {
            return String(parseInt(String(intNumber), 2));
        };
        Integer2.bitCount = function (i) {
            i = i - (i >>> 1 & 1431655765);
            i = (i & 858993459) + (i >>> 2 & 858993459);
            i = i + (i >>> 4) & 252645135;
            i = i + (i >>> 8);
            i = i + (i >>> 16);
            return i & 63;
        };
        Integer2.truncDivision = function (dividend, divisor) {
            return Math.trunc(dividend / divisor);
        };
        Integer2.parseInt = function (num, radix) {
            if (radix === void 0) {
                radix = void 0;
            }
            return parseInt(num, radix);
        };
        Integer2.MIN_VALUE_32_BITS = -2147483648;
        Integer2.MAX_VALUE = Number.MAX_SAFE_INTEGER;
        return Integer2;
    })());
    var Integer_default = Integer;
    // package/esm/core/ArithmeticException.js
    var __extends4 = /* @__PURE__ */ (function () {
        var extendStatics = function (d, b) {
            extendStatics = Object.setPrototypeOf || { __proto__: [] } instanceof Array && function (d2, b2) {
                d2.__proto__ = b2;
            } || function (d2, b2) {
                for (var p in b2)
                    if (b2.hasOwnProperty(p))
                        d2[p] = b2[p];
            };
            return extendStatics(d, b);
        };
        return function (d, b) {
            extendStatics(d, b);
            function __() {
                this.constructor = d;
            }
            d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
        };
    })();
    var ArithmeticException = (
    /** @class */
    (function (_super) {
        __extends4(ArithmeticException2, _super);
        function ArithmeticException2() {
            return _super !== null && _super.apply(this, arguments) || this;
        }
        ArithmeticException2.kind = "ArithmeticException";
        return ArithmeticException2;
    })(Exception_default));
    var ArithmeticException_default = ArithmeticException;
    // package/esm/core/common/reedsolomon/GenericGF.js
    var __extends5 = /* @__PURE__ */ (function () {
        var extendStatics = function (d, b) {
            extendStatics = Object.setPrototypeOf || { __proto__: [] } instanceof Array && function (d2, b2) {
                d2.__proto__ = b2;
            } || function (d2, b2) {
                for (var p in b2)
                    if (b2.hasOwnProperty(p))
                        d2[p] = b2[p];
            };
            return extendStatics(d, b);
        };
        return function (d, b) {
            extendStatics(d, b);
            function __() {
                this.constructor = d;
            }
            d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
        };
    })();
    var GenericGF = (
    /** @class */
    (function (_super) {
        __extends5(GenericGF2, _super);
        function GenericGF2(primitive, size, generatorBase) {
            var _this = _super.call(this) || this;
            _this.primitive = primitive;
            _this.size = size;
            _this.generatorBase = generatorBase;
            var expTable = new Int32Array(size);
            var x = 1;
            for (var i = 0; i < size; i++) {
                expTable[i] = x;
                x *= 2;
                if (x >= size) {
                    x ^= primitive;
                    x &= size - 1;
                }
            }
            _this.expTable = expTable;
            var logTable = new Int32Array(size);
            for (var i = 0; i < size - 1; i++) {
                logTable[expTable[i]] = i;
            }
            _this.logTable = logTable;
            _this.zero = new GenericGFPoly_default(_this, Int32Array.from([0]));
            _this.one = new GenericGFPoly_default(_this, Int32Array.from([1]));
            return _this;
        }
        GenericGF2.prototype.getZero = function () {
            return this.zero;
        };
        GenericGF2.prototype.getOne = function () {
            return this.one;
        };
        GenericGF2.prototype.buildMonomial = function (degree, coefficient) {
            if (degree < 0) {
                throw new IllegalArgumentException_default();
            }
            if (coefficient === 0) {
                return this.zero;
            }
            var coefficients = new Int32Array(degree + 1);
            coefficients[0] = coefficient;
            return new GenericGFPoly_default(this, coefficients);
        };
        GenericGF2.prototype.inverse = function (a) {
            if (a === 0) {
                throw new ArithmeticException_default();
            }
            return this.expTable[this.size - this.logTable[a] - 1];
        };
        GenericGF2.prototype.multiply = function (a, b) {
            if (a === 0 || b === 0) {
                return 0;
            }
            return this.expTable[(this.logTable[a] + this.logTable[b]) % (this.size - 1)];
        };
        GenericGF2.prototype.getSize = function () {
            return this.size;
        };
        GenericGF2.prototype.getGeneratorBase = function () {
            return this.generatorBase;
        };
        GenericGF2.prototype.toString = function () {
            return "GF(0x" + Integer_default.toHexString(this.primitive) + "," + this.size + ")";
        };
        GenericGF2.prototype.equals = function (o) {
            return o === this;
        };
        GenericGF2.AZTEC_DATA_12 = new GenericGF2(4201, 4096, 1);
        GenericGF2.AZTEC_DATA_10 = new GenericGF2(1033, 1024, 1);
        GenericGF2.AZTEC_DATA_6 = new GenericGF2(67, 64, 1);
        GenericGF2.AZTEC_PARAM = new GenericGF2(19, 16, 1);
        GenericGF2.QR_CODE_FIELD_256 = new GenericGF2(285, 256, 0);
        GenericGF2.DATA_MATRIX_FIELD_256 = new GenericGF2(301, 256, 1);
        GenericGF2.AZTEC_DATA_8 = GenericGF2.DATA_MATRIX_FIELD_256;
        GenericGF2.MAXICODE_FIELD_64 = GenericGF2.AZTEC_DATA_6;
        return GenericGF2;
    })(AbstractGenericGF_default));
    var GenericGF_default = GenericGF;
    // package/esm/core/common/reedsolomon/ReedSolomonEncoder.js
    var ReedSolomonEncoder = (
    /** @class */
    (function () {
        function ReedSolomonEncoder2(field2) {
            this.field = field2;
            this.cachedGenerators = [];
            this.cachedGenerators.push(new GenericGFPoly_default(field2, Int32Array.from([1])));
        }
        ReedSolomonEncoder2.prototype.buildGenerator = function (degree) {
            var cachedGenerators = this.cachedGenerators;
            if (degree >= cachedGenerators.length) {
                var lastGenerator = cachedGenerators[cachedGenerators.length - 1];
                var field2 = this.field;
                for (var d = cachedGenerators.length; d <= degree; d++) {
                    var nextGenerator = lastGenerator.multiply(new GenericGFPoly_default(field2, Int32Array.from([1, field2.exp(d - 1 + field2.getGeneratorBase())])));
                    cachedGenerators.push(nextGenerator);
                    lastGenerator = nextGenerator;
                }
            }
            return cachedGenerators[degree];
        };
        ReedSolomonEncoder2.prototype.encode = function (toEncode, ecBytes) {
            if (ecBytes === 0) {
                throw new IllegalArgumentException_default("No error correction bytes");
            }
            var dataBytes = toEncode.length - ecBytes;
            if (dataBytes <= 0) {
                throw new IllegalArgumentException_default("No data bytes provided");
            }
            var generator = this.buildGenerator(ecBytes);
            var infoCoefficients = new Int32Array(dataBytes);
            System_default.arraycopy(toEncode, 0, infoCoefficients, 0, dataBytes);
            var info = new GenericGFPoly_default(this.field, infoCoefficients);
            info = info.multiplyByMonomial(ecBytes, 1);
            var remainder = info.divide(generator)[1];
            var coefficients = remainder.getCoefficients();
            var numZeroCoefficients = ecBytes - coefficients.length;
            for (var i = 0; i < numZeroCoefficients; i++) {
                toEncode[dataBytes + i] = 0;
            }
            System_default.arraycopy(coefficients, 0, toEncode, dataBytes + numZeroCoefficients, coefficients.length);
        };
        return ReedSolomonEncoder2;
    })());
    var ReedSolomonEncoder_default = ReedSolomonEncoder;
    // package/esm/core/ReedSolomonException.js
    var __extends6 = /* @__PURE__ */ (function () {
        var extendStatics = function (d, b) {
            extendStatics = Object.setPrototypeOf || { __proto__: [] } instanceof Array && function (d2, b2) {
                d2.__proto__ = b2;
            } || function (d2, b2) {
                for (var p in b2)
                    if (b2.hasOwnProperty(p))
                        d2[p] = b2[p];
            };
            return extendStatics(d, b);
        };
        return function (d, b) {
            extendStatics(d, b);
            function __() {
                this.constructor = d;
            }
            d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
        };
    })();
    var ReedSolomonException = (
    /** @class */
    (function (_super) {
        __extends6(ReedSolomonException2, _super);
        function ReedSolomonException2() {
            return _super !== null && _super.apply(this, arguments) || this;
        }
        ReedSolomonException2.kind = "ReedSolomonException";
        return ReedSolomonException2;
    })(Exception_default));
    var ReedSolomonException_default = ReedSolomonException;
    // package/esm/core/IllegalStateException.js
    var __extends7 = /* @__PURE__ */ (function () {
        var extendStatics = function (d, b) {
            extendStatics = Object.setPrototypeOf || { __proto__: [] } instanceof Array && function (d2, b2) {
                d2.__proto__ = b2;
            } || function (d2, b2) {
                for (var p in b2)
                    if (b2.hasOwnProperty(p))
                        d2[p] = b2[p];
            };
            return extendStatics(d, b);
        };
        return function (d, b) {
            extendStatics(d, b);
            function __() {
                this.constructor = d;
            }
            d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
        };
    })();
    var IllegalStateException = (
    /** @class */
    (function (_super) {
        __extends7(IllegalStateException2, _super);
        function IllegalStateException2() {
            return _super !== null && _super.apply(this, arguments) || this;
        }
        IllegalStateException2.kind = "IllegalStateException";
        return IllegalStateException2;
    })(Exception_default));
    var IllegalStateException_default = IllegalStateException;
    // package/esm/core/common/reedsolomon/ReedSolomonDecoder.js
    var ReedSolomonDecoder = (
    /** @class */
    (function () {
        function ReedSolomonDecoder2(field2) {
            this.field = field2;
        }
        ReedSolomonDecoder2.prototype.decode = function (received, twoS) {
            var field2 = this.field;
            var poly = new GenericGFPoly_default(field2, received);
            var syndromeCoefficients = new Int32Array(twoS);
            var noError = true;
            for (var i = 0; i < twoS; i++) {
                var evalResult = poly.evaluateAt(field2.exp(i + field2.getGeneratorBase()));
                syndromeCoefficients[syndromeCoefficients.length - 1 - i] = evalResult;
                if (evalResult !== 0) {
                    noError = false;
                }
            }
            if (noError) {
                return;
            }
            var syndrome = new GenericGFPoly_default(field2, syndromeCoefficients);
            var sigmaOmega = this.runEuclideanAlgorithm(field2.buildMonomial(twoS, 1), syndrome, twoS);
            var sigma = sigmaOmega[0];
            var omega = sigmaOmega[1];
            var errorLocations = this.findErrorLocations(sigma);
            var errorMagnitudes = this.findErrorMagnitudes(omega, errorLocations);
            for (var i = 0; i < errorLocations.length; i++) {
                var position = received.length - 1 - field2.log(errorLocations[i]);
                if (position < 0) {
                    throw new ReedSolomonException_default("Bad error location");
                }
                received[position] = GenericGF_default.addOrSubtract(received[position], errorMagnitudes[i]);
            }
        };
        ReedSolomonDecoder2.prototype.runEuclideanAlgorithm = function (a, b, R) {
            if (a.getDegree() < b.getDegree()) {
                var temp = a;
                a = b;
                b = temp;
            }
            var field2 = this.field;
            var rLast = a;
            var r = b;
            var tLast = field2.getZero();
            var t = field2.getOne();
            while (r.getDegree() >= (R / 2 | 0)) {
                var rLastLast = rLast;
                var tLastLast = tLast;
                rLast = r;
                tLast = t;
                if (rLast.isZero()) {
                    throw new ReedSolomonException_default("r_{i-1} was zero");
                }
                r = rLastLast;
                var q = field2.getZero();
                var denominatorLeadingTerm = rLast.getCoefficient(rLast.getDegree());
                var dltInverse = field2.inverse(denominatorLeadingTerm);
                while (r.getDegree() >= rLast.getDegree() && !r.isZero()) {
                    var degreeDiff = r.getDegree() - rLast.getDegree();
                    var scale = field2.multiply(r.getCoefficient(r.getDegree()), dltInverse);
                    q = q.addOrSubtract(field2.buildMonomial(degreeDiff, scale));
                    r = r.addOrSubtract(rLast.multiplyByMonomial(degreeDiff, scale));
                }
                t = q.multiply(tLast).addOrSubtract(tLastLast);
                if (r.getDegree() >= rLast.getDegree()) {
                    throw new IllegalStateException_default("Division algorithm failed to reduce polynomial?");
                }
            }
            var sigmaTildeAtZero = t.getCoefficient(0);
            if (sigmaTildeAtZero === 0) {
                throw new ReedSolomonException_default("sigmaTilde(0) was zero");
            }
            var inverse = field2.inverse(sigmaTildeAtZero);
            var sigma = t.multiplyScalar(inverse);
            var omega = r.multiplyScalar(inverse);
            return [sigma, omega];
        };
        ReedSolomonDecoder2.prototype.findErrorLocations = function (errorLocator) {
            var numErrors = errorLocator.getDegree();
            if (numErrors === 1) {
                return Int32Array.from([errorLocator.getCoefficient(1)]);
            }
            var result = new Int32Array(numErrors);
            var e = 0;
            var field2 = this.field;
            for (var i = 1; i < field2.getSize() && e < numErrors; i++) {
                if (errorLocator.evaluateAt(i) === 0) {
                    result[e] = field2.inverse(i);
                    e++;
                }
            }
            if (e !== numErrors) {
                throw new ReedSolomonException_default("Error locator degree does not match number of roots");
            }
            return result;
        };
        ReedSolomonDecoder2.prototype.findErrorMagnitudes = function (errorEvaluator, errorLocations) {
            var s = errorLocations.length;
            var result = new Int32Array(s);
            var field2 = this.field;
            for (var i = 0; i < s; i++) {
                var xiInverse = field2.inverse(errorLocations[i]);
                var denominator = 1;
                for (var j = 0; j < s; j++) {
                    if (i !== j) {
                        var term = field2.multiply(errorLocations[j], xiInverse);
                        var termPlus1 = (term & 1) === 0 ? term | 1 : term & ~1;
                        denominator = field2.multiply(denominator, termPlus1);
                    }
                }
                result[i] = field2.multiply(errorEvaluator.evaluateAt(xiInverse), field2.inverse(denominator));
                if (field2.getGeneratorBase() !== 0) {
                    result[i] = field2.multiply(result[i], xiInverse);
                }
            }
            return result;
        };
        return ReedSolomonDecoder2;
    })());
    var ReedSolomonDecoder_default = ReedSolomonDecoder;
    // vendor.js
    var field = GenericGF_default.QR_CODE_FIELD_256;
    self.SonarisWaveEncoder = new ReedSolomonEncoder_default(field);
    self.SonarisWaveDecoder = new ReedSolomonDecoder_default(field);
})();
